import test from 'node:test';
import assert from 'node:assert/strict';
import { io as ioClient, type Socket } from 'socket.io-client';
import { Events, GAME, MatchPhase, type RoomStateMessage, type WorldSnapshot } from '@bahia/shared';
import { createServer, type StartedServer } from '../src/index.js';

/**
 * Teste de ponta a ponta pela rede real: dois clientes socket.io de verdade,
 * conversando com o servidor de verdade. E o mais proximo que da de "dois
 * computadores diferentes" sem dois computadores.
 */

function connect(port: number): Promise<Socket> {
  const socket = ioClient(`http://127.0.0.1:${port}`, {
    transports: ['websocket'],
    forceNew: true,
    reconnection: false,
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout ao conectar')), 5000);
    socket.on('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.on('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function once<T>(socket: Socket, event: string, timeoutMs = 6000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout esperando ${event}`)), timeoutMs);
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

/** Espera um snapshot que satisfaca a condicao (ou estoura o tempo). */
function waitSnapshot(
  socket: Socket,
  predicate: (s: WorldSnapshot) => boolean,
  timeoutMs = 8000,
): Promise<WorldSnapshot> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(Events.SNAPSHOT, handler);
      reject(new Error('timeout esperando snapshot'));
    }, timeoutMs);
    const handler = (s: WorldSnapshot) => {
      if (!predicate(s)) return;
      clearTimeout(timer);
      socket.off(Events.SNAPSHOT, handler);
      resolve(s);
    };
    socket.on(Events.SNAPSHOT, handler);
  });
}

let server: StartedServer;
let port = 0;

test.before(async () => {
  server = await createServer(0);
  port = server.port;
});

test.after(async () => {
  await server.close();
});

test('fluxo completo: criar sala, entrar pelo codigo, partida comecar', async () => {
  const sa = await connect(port);
  const sb = await connect(port);
  try {
    sa.emit(Events.ROOM_CREATE, { name: 'Carlos' });
    const stateA = await once<RoomStateMessage>(sa, Events.ROOM_STATE);

    assert.match(stateA.code, /^BAH[0-9A-Z]{3}$/, `codigo fora do padrao: ${stateA.code}`);
    assert.equal(stateA.players.length, 1);
    assert.equal(stateA.phase, MatchPhase.WAITING_FOR_PLAYERS);
    assert.ok(stateA.youToken.length >= 16, 'o cliente precisa do token para reconectar');

    const bothA = once<RoomStateMessage>(sa, Events.ROOM_STATE);
    sb.emit(Events.ROOM_JOIN, { code: stateA.code, name: 'Amigo' });
    const stateB = await once<RoomStateMessage>(sb, Events.ROOM_STATE);
    const stateA2 = await bothA;

    assert.equal(stateB.players.length, 2, 'o segundo jogador nao entrou');
    assert.equal(stateA2.players.length, 2, 'o primeiro jogador nao foi avisado');
    assert.notEqual(stateA.youId, stateB.youId, 'os dois receberam o mesmo id');
    assert.notEqual(stateA.youToken, stateB.youToken, 'tokens de sessao colidiram');

    // A partida comeca sozinha quando os dois estao conectados.
    const countdown = await waitSnapshot(sa, (s) => s.phase === MatchPhase.COUNTDOWN);
    assert.equal(countdown.players.length, 2);
    assert.ok(countdown.phaseEndsAt > countdown.t, 'o countdown precisa de prazo');
    // Os dois nascem em pontos diferentes.
    const [p1, p2] = countdown.players;
    assert.ok(
      Math.hypot(p1.pos.x - p2.pos.x, p1.pos.z - p2.pos.z) > 20,
      'os dois nasceram no mesmo lugar',
    );

    const playing = await waitSnapshot(sb, (s) => s.phase === MatchPhase.PLAYING);
    assert.equal(playing.round, 1);
  } finally {
    sa.close();
    sb.close();
  }
});

test('o movimento de um jogador chega ao outro pela rede', async () => {
  const sa = await connect(port);
  const sb = await connect(port);
  try {
    sa.emit(Events.ROOM_CREATE, { name: 'Carlos' });
    const stateA = await once<RoomStateMessage>(sa, Events.ROOM_STATE);
    sb.emit(Events.ROOM_JOIN, { code: stateA.code, name: 'Amigo' });
    await once<RoomStateMessage>(sb, Events.ROOM_STATE);

    const start = await waitSnapshot(sb, (s) => s.phase === MatchPhase.PLAYING);
    const before = start.players.find((p) => p.id === stateA.youId)!;

    // A anda para frente por ~800ms, mandando input como o cliente real manda.
    let seq = 0;
    const interval = setInterval(() => {
      const commands = [];
      for (let i = 0; i < 3; i++) {
        commands.push({
          seq: ++seq,
          dtMs: 1000 / 60,
          buttons: 1, // FORWARD
          yaw: before.yaw,
          pitch: 0,
          weapon: 1,
        });
      }
      sa.emit(Events.INPUT, { c: commands });
    }, 50);

    const moved = await waitSnapshot(sb, (s) => {
      const me = s.players.find((p) => p.id === stateA.youId);
      return !!me && Math.hypot(me.pos.x - before.pos.x, me.pos.z - before.pos.z) > 1.5;
    });
    clearInterval(interval);

    const after = moved.players.find((p) => p.id === stateA.youId)!;
    assert.ok(after.lastProcessedSeq > 0, 'o servidor nao confirmou os inputs');
    assert.ok(after.speed > 0.5, 'o outro cliente nao ve a velocidade para animar');
  } finally {
    sa.close();
    sb.close();
  }
});

test('codigo inexistente, invalido e sala cheia geram erro explicito', async () => {
  const sa = await connect(port);
  const sb = await connect(port);
  const sc = await connect(port);
  try {
    sa.emit(Events.ROOM_CREATE, { name: 'Carlos' });
    const stateA = await once<RoomStateMessage>(sa, Events.ROOM_STATE);

    const sd = await connect(port);
    sd.emit(Events.ROOM_JOIN, { code: 'BAHZZZ', name: 'Ninguem' });
    const notFound = await once<any>(sd, Events.ROOM_ERROR);
    assert.equal(notFound.code, 'NOT_FOUND');
    assert.ok(notFound.message.length > 5, 'o erro precisa de mensagem legivel');

    sd.emit(Events.ROOM_JOIN, { code: 'xxx', name: 'Ninguem' });
    const invalid = await once<any>(sd, Events.ROOM_ERROR);
    assert.equal(invalid.code, 'INVALID_CODE');

    sd.emit(Events.ROOM_JOIN, { code: stateA.code, name: '   ' });
    const badName = await once<any>(sd, Events.ROOM_ERROR);
    assert.equal(badName.code, 'INVALID_NAME');
    sd.close();

    sb.emit(Events.ROOM_JOIN, { code: stateA.code, name: 'Amigo' });
    await once<RoomStateMessage>(sb, Events.ROOM_STATE);

    sc.emit(Events.ROOM_JOIN, { code: stateA.code, name: 'Terceiro' });
    const full = await once<any>(sc, Events.ROOM_ERROR);
    assert.equal(full.code, 'FULL', 'um terceiro jogador entrou numa sala 1v1');
  } finally {
    sa.close();
    sb.close();
    sc.close();
  }
});

test('desconexao avisa o adversario e libera a sala', async () => {
  const sa = await connect(port);
  const sb = await connect(port);
  try {
    sa.emit(Events.ROOM_CREATE, { name: 'Carlos' });
    const stateA = await once<RoomStateMessage>(sa, Events.ROOM_STATE);
    sb.emit(Events.ROOM_JOIN, { code: stateA.code, name: 'Amigo' });
    const stateB = await once<RoomStateMessage>(sb, Events.ROOM_STATE);
    await waitSnapshot(sa, (s) => s.phase === MatchPhase.PLAYING);

    const roundEnd = once<any>(sa, Events.ROUND_END);
    sb.close();
    const end = await roundEnd;
    assert.equal(end.reason, 'DISCONNECT');
    assert.equal(end.winnerId, stateA.youId, 'quem ficou deveria levar o round');

    // O jogador sai do estado "conectado" para o outro cliente.
    const seen = await waitSnapshot(sa, (s) =>
      s.players.some((p) => p.id === stateB.youId && !p.connected),
    );
    assert.ok(seen, 'o adversario continua aparecendo como conectado');
  } finally {
    sa.close();
    sb.close();
  }
});

test('reconexao com token devolve o jogador a mesma sala e placar', async () => {
  const sa = await connect(port);
  let sb = await connect(port);
  try {
    sa.emit(Events.ROOM_CREATE, { name: 'Carlos' });
    const stateA = await once<RoomStateMessage>(sa, Events.ROOM_STATE);
    sb.emit(Events.ROOM_JOIN, { code: stateA.code, name: 'Amigo' });
    const stateB = await once<RoomStateMessage>(sb, Events.ROOM_STATE);
    await waitSnapshot(sa, (s) => s.phase === MatchPhase.PLAYING);

    sb.close();
    await once<any>(sa, Events.ROUND_END);

    sb = await connect(port);
    sb.emit(Events.ROOM_JOIN, {
      code: stateA.code,
      name: 'Amigo',
      token: stateB.youToken,
    });
    const back = await once<RoomStateMessage>(sb, Events.ROOM_STATE);
    assert.equal(back.youId, stateB.youId, 'reconectou como outro jogador');
    assert.equal(back.players.length, 2, 'o slot antigo nao foi reaproveitado');

    const resumed = await waitSnapshot(sb, (s) => s.phase === MatchPhase.COUNTDOWN);
    assert.equal(resumed.round, 2, 'a partida deveria continuar do round 2');
    const scores = resumed.players.map((p) => p.score).sort();
    assert.deepEqual(scores, [0, 1], 'o placar nao sobreviveu a reconexao');
  } finally {
    sa.close();
    sb.close();
  }
});

test('o endpoint /health responde para monitoramento e deploy', async () => {
  const res = await fetch(`http://127.0.0.1:${port}/health`);
  assert.equal(res.status, 200);
  const body = (await res.json()) as any;
  assert.equal(body.ok, true);
  assert.equal(typeof body.rooms, 'number');
});

test('o servidor ignora input de quem nao esta em sala (sem crash)', async () => {
  const s = await connect(port);
  try {
    s.emit(Events.INPUT, { c: [{ seq: 1, dtMs: 16, buttons: 1, yaw: 0, pitch: 0, weapon: 1 }] });
    s.emit(Events.INPUT, { c: 'lixo' });
    s.emit(Events.INPUT, null);
    s.emit(Events.REMATCH);
    const errors: any[] = [];
    s.on(Events.ROOM_ERROR, (e) => errors.push(e));
    s.emit(Events.ROOM_JOIN, null);
    s.emit(Events.ROOM_CREATE, { name: { objeto: 'invalido' } });
    await new Promise((r) => setTimeout(r, 300));
    const codes = errors.map((e) => e.code);
    assert.ok(codes.includes('INVALID_CODE'), `faltou INVALID_CODE em ${codes.join(',')}`);
    assert.ok(codes.includes('INVALID_NAME'), `faltou INVALID_NAME em ${codes.join(',')}`);
    const health = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(health.status, 200, 'o servidor caiu com mensagens malformadas');
  } finally {
    s.close();
  }
});
