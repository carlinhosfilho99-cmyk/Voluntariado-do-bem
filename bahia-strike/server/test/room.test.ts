import test from 'node:test';
import assert from 'node:assert/strict';
import { Button, Events, GAME, MatchPhase, getWeapon } from '@bahia/shared';
import { cmd, makeRoom, place, run, type Harness } from './helpers.js';
import type { ServerPlayer } from '../src/Player.js';

const T0 = 1_000_000;
const LOOKING_PLUS_Z = Math.PI;

/** Leva a sala de WAITING ate PLAYING e devolve o instante atual. */
function toPlaying(h: Harness, start = T0): number {
  h.room.tick(start);
  assert.equal(h.room.phase, MatchPhase.COUNTDOWN);
  const t = start + GAME.COUNTDOWN_MS + 20;
  h.room.tick(t);
  assert.equal(h.room.phase, MatchPhase.PLAYING);
  return t;
}

/** Posiciona os dois frente a frente, a 6m, longe de qualquer geometria. */
function faceOff(h: Harness, now: number): void {
  place(h.a, { x: 10, y: 0, z: -3 }, LOOKING_PLUS_Z, 0, now);
  place(h.b, { x: 10, y: 0, z: 3 }, 0, 0, now);
}

function fire(h: Harness, p: ServerPlayer, t: number): void {
  p.pending.push(cmd(p, { buttons: Button.FIRE }));
  h.room.tick(t);
}

// ------------------------------------------------------- maquina de estados

test('dois jogadores conectados iniciam countdown e depois PLAYING', () => {
  const h = makeRoom(T0);
  assert.equal(h.room.phase, MatchPhase.WAITING_FOR_PLAYERS);
  const t = toPlaying(h);
  assert.equal(h.room.round, 1);
  assert.ok(t > T0);
});

test('sozinho na sala a partida NAO comeca', () => {
  const h = makeRoom(T0);
  h.b.connected = false;
  run(h, T0, 5000);
  assert.equal(h.room.phase, MatchPhase.WAITING_FOR_PLAYERS);
});

test('durante o COUNTDOWN o jogador nao anda', () => {
  const h = makeRoom(T0);
  h.room.tick(T0);
  faceOff(h, T0);
  const z0 = h.a.movement.pos.z;
  run(h, T0, GAME.COUNTDOWN_MS - 200, () => {
    h.a.pending.push(cmd(h.a, { buttons: Button.FORWARD | Button.SPRINT }));
  });
  assert.ok(Math.abs(h.a.movement.pos.z - z0) < 0.01, 'andou durante o countdown');
});

test('durante o COUNTDOWN o jogador nao atira', () => {
  const h = makeRoom(T0);
  h.room.tick(T0);
  faceOff(h, T0);
  const ammo0 = h.a.ammo[h.a.weapon];
  run(h, T0, GAME.COUNTDOWN_MS - 200, () => {
    h.a.pending.push(cmd(h.a, { buttons: Button.FIRE }));
  });
  assert.equal(h.a.ammo[h.a.weapon], ammo0, 'gastou municao no countdown');
  assert.equal(h.of(Events.SHOT).length, 0, 'saiu tiro no countdown');
  assert.equal(h.b.hp, GAME.MAX_HP);
});

test('em PLAYING o jogador anda e o outro ve isso no snapshot', () => {
  const h = makeRoom(T0);
  let t = toPlaying(h);
  faceOff(h, t);
  h.clear();
  const z0 = h.a.movement.pos.z;
  t = run(h, t, 600, () => {
    h.a.pending.push(cmd(h.a, { buttons: Button.FORWARD }));
  });
  assert.ok(h.a.movement.pos.z > z0 + 1, 'nao andou em PLAYING');

  const snaps = h.of(Events.SNAPSHOT);
  assert.ok(snaps.length > 5, 'snapshots nao estao sendo enviados');
  const last = snaps[snaps.length - 1];
  const aSnap = last.players.find((p: any) => p.id === h.a.id);
  assert.ok(
    Math.abs(aSnap.pos.z - h.a.movement.pos.z) < 0.001,
    'o snapshot nao reflete a posicao autoritativa',
  );
  assert.ok(aSnap.lastProcessedSeq > 0, 'o snapshot precisa confirmar o ultimo input');
});

// -------------------------------------------------------------- combate

test('dois headshots de rifle matam e encerram o round', () => {
  const h = makeRoom(T0);
  let t = toPlaying(h);
  faceOff(h, t);
  h.clear();

  fire(h, h.a, t);
  assert.equal(h.of(Events.SHOT).length, 1, 'o tiro nao saiu');
  // O alvo recebe o evento preciso; o atacante recebe a versao com hp oculto.
  const dmg1 = h.of(Events.DAMAGE).filter((d: any) => d.hp >= 0);
  const confirmacao = h.of(Events.DAMAGE).filter((d: any) => d.hp === -1);
  assert.equal(dmg1.length, 1, 'o dano nao foi aplicado');
  assert.equal(confirmacao.length, 1, 'o atacante nao recebeu confirmacao de acerto');
  assert.equal(dmg1[0].region, 'HEAD');
  assert.ok(h.b.hp < GAME.MAX_HP, 'o alvo nao perdeu vida');

  t += getWeapon(1).fireIntervalMs + 20;
  fire(h, h.a, t);

  assert.equal(h.b.alive, false, 'o alvo deveria estar morto');
  assert.equal(h.room.phase, MatchPhase.ROUND_END);
  const deaths = h.of(Events.DEATH);
  assert.equal(deaths.length, 1);
  assert.equal(deaths[0].victimId, h.b.id);
  assert.equal(deaths[0].killerId, h.a.id);
  const ends = h.of(Events.ROUND_END);
  assert.equal(ends.length, 1, 'o round nao pode terminar duas vezes');
  assert.equal(ends[0].winnerId, h.a.id);
  assert.equal(h.a.score, 1);
  assert.equal(h.b.score, 0);
});

test('o jogador morto nao atira nem anda', () => {
  const h = makeRoom(T0);
  let t = toPlaying(h);
  faceOff(h, t);
  h.b.hp = 1;
  h.b.armor = 0;
  fire(h, h.a, t);
  assert.equal(h.b.alive, false);

  h.clear();
  const pos0 = { ...h.b.movement.pos };
  const ammo0 = h.b.ammo[h.b.weapon];
  t = run(h, t + 20, 500, () => {
    h.b.pending.push(cmd(h.b, { buttons: Button.FIRE | Button.FORWARD | Button.JUMP }));
  });
  assert.equal(h.of(Events.SHOT).length, 0, 'morto atirou');
  assert.equal(h.b.ammo[h.b.weapon], ammo0, 'morto gastou municao');
  assert.ok(Math.hypot(h.b.movement.pos.x - pos0.x, h.b.movement.pos.z - pos0.z) < 0.01);
});

test('a parede bloqueia o tiro entre os dois jogadores', () => {
  const h = makeRoom(T0);
  const t = toPlaying(h);
  // Separados pelo casarao do quarteirao noroeste (x de -24 a -11).
  place(h.a, { x: -26, y: 0, z: -20 }, -Math.PI / 2, 0, t);
  place(h.b, { x: -8, y: 0, z: -20 }, Math.PI / 2, 0, t);
  h.clear();
  fire(h, h.a, t);
  assert.equal(h.of(Events.SHOT).length, 1, 'o disparo deve acontecer');
  assert.equal(h.of(Events.DAMAGE).length, 0, 'o tiro atravessou o casarao');
  assert.equal(h.b.hp, GAME.MAX_HP);
});

test('empate: os dois morrem no mesmo tick, ninguem pontua', () => {
  const h = makeRoom(T0);
  const t = toPlaying(h);
  faceOff(h, t);
  h.a.hp = 1;
  h.a.armor = 0;
  h.b.hp = 1;
  h.b.armor = 0;
  h.clear();

  h.a.pending.push(cmd(h.a, { buttons: Button.FIRE }));
  h.b.pending.push(cmd(h.b, { buttons: Button.FIRE }));
  h.room.tick(t);

  const deaths = h.of(Events.DEATH);
  assert.equal(deaths.length, 2, 'os dois deveriam morrer');
  assert.ok(deaths.every((d: any) => d.trade === true));
  const end = h.of(Events.ROUND_END)[0];
  assert.equal(end.reason, 'TRADE');
  assert.equal(end.winnerId, null);
  assert.equal(h.a.score, 0);
  assert.equal(h.b.score, 0);
});

test('queda para fora do mundo mata e entrega o round ao adversario', () => {
  const h = makeRoom(T0);
  const t = toPlaying(h);
  faceOff(h, t);
  h.a.movement.pos.y = GAME.PLAYER.KILL_Y - 5;
  h.a.pending.push(cmd(h.a, {}));
  h.room.tick(t);
  assert.equal(h.a.alive, false);
  assert.equal(h.of(Events.ROUND_END)[0].winnerId, h.b.id);
});

// ------------------------------------------------------- municao e recarga

test('cada disparo consome municao; sem municao nao sai tiro', () => {
  const h = makeRoom(T0);
  let t = toPlaying(h);
  faceOff(h, t);
  const w = getWeapon(h.a.weapon);
  h.a.ammo[h.a.weapon] = 1;
  h.b.hp = 999;
  h.b.armor = 0;
  h.clear();

  fire(h, h.a, t);
  assert.equal(h.a.ammo[h.a.weapon], 0, 'o tiro nao consumiu municao');
  t += w.fireIntervalMs + 20;
  fire(h, h.a, t);
  assert.equal(h.of(Events.SHOT).length, 1, 'atirou com pente vazio');
});

test('recarga leva o tempo da arma e nao permite atirar no meio', () => {
  const h = makeRoom(T0);
  let t = toPlaying(h);
  faceOff(h, t);
  const w = getWeapon(h.a.weapon);
  h.a.ammo[h.a.weapon] = 2;
  const reserve0 = h.a.reserve[h.a.weapon];
  h.clear();

  h.a.pending.push(cmd(h.a, { buttons: Button.RELOAD }));
  h.room.tick(t);
  assert.ok(h.a.reloadEndsAt > 0, 'a recarga nao comecou');

  t += 300;
  fire(h, h.a, t);
  assert.equal(h.of(Events.SHOT).length, 0, 'atirou durante a recarga');

  t += w.reloadMs;
  h.room.tick(t);
  assert.equal(h.a.ammo[h.a.weapon], w.magazine, 'o pente nao encheu');
  assert.equal(h.a.reserve[h.a.weapon], reserve0 - (w.magazine - 2), 'a reserva nao foi debitada');
});

test('recarregar com pente cheio ou sem reserva nao faz nada', () => {
  const h = makeRoom(T0);
  const t = toPlaying(h);
  h.a.pending.push(cmd(h.a, { buttons: Button.RELOAD }));
  h.room.tick(t);
  assert.equal(h.a.reloadEndsAt, 0, 'iniciou recarga com pente cheio');

  h.a.ammo[h.a.weapon] = 0;
  h.a.reserve[h.a.weapon] = 0;
  h.a.pending.push(cmd(h.a, { buttons: Button.RELOAD }));
  h.room.tick(t + 20);
  assert.equal(h.a.reloadEndsAt, 0, 'iniciou recarga sem reserva');
});

test('trocar de arma cancela a recarga e impoe tempo de saque', () => {
  const h = makeRoom(T0);
  let t = toPlaying(h);
  faceOff(h, t);
  h.a.ammo[h.a.weapon] = 1;
  h.a.pending.push(cmd(h.a, { buttons: Button.RELOAD }));
  h.room.tick(t);
  assert.ok(h.a.reloadEndsAt > 0);

  t += 100;
  h.a.pending.push(cmd(h.a, { weapon: 0 }));
  h.room.tick(t);
  assert.equal(h.a.reloadEndsAt, 0, 'a recarga deveria ter sido cancelada');
  assert.equal(h.a.weapon, 0);

  h.clear();
  fire(h, h.a, t + 50);
  assert.equal(h.of(Events.SHOT).length, 0, 'atirou antes de sacar a arma');
  // Solta o gatilho: a pistola e semiautomatica e exige um novo clique.
  h.a.pending.push(cmd(h.a, { buttons: 0, weapon: 0 }));
  h.room.tick(t + 200);
  fire(h, h.a, t + 300);
  assert.equal(h.of(Events.SHOT).length, 1, 'nao atirou depois do saque');
});

test('arma semiautomatica exige soltar o gatilho', () => {
  const h = makeRoom(T0);
  let t = toPlaying(h);
  faceOff(h, t);
  h.a.weapon = 0; // pistola
  h.a.nextFireAt = 0;
  h.clear();
  // Segura o gatilho por 1 segundo: deveria sair 1 tiro so.
  t = run(h, t, 1000, () => {
    h.a.pending.push(cmd(h.a, { buttons: Button.FIRE, weapon: 0 }));
  });
  assert.equal(h.of(Events.SHOT).length, 1, 'pistola virou automatica segurando o botao');
});

// ---------------------------------------------------------------- rounds

test('novo round restaura vida, colete, municao e posicao', () => {
  const h = makeRoom(T0);
  let t = toPlaying(h);
  faceOff(h, t);
  h.b.hp = 1;
  h.b.armor = 0;
  h.a.ammo[h.a.weapon] = 3;
  fire(h, h.a, t);
  assert.equal(h.room.phase, MatchPhase.ROUND_END);

  t = run(h, t, GAME.ROUND_END_MS + 100);
  assert.equal(h.room.phase, MatchPhase.COUNTDOWN);
  assert.equal(h.room.round, 2);
  for (const p of [h.a, h.b]) {
    assert.equal(p.hp, GAME.MAX_HP, 'vida nao foi restaurada');
    assert.equal(p.armor, GAME.MAX_ARMOR, 'colete nao foi restaurado');
    assert.equal(p.alive, true, 'jogador nao voltou vivo');
    assert.equal(p.ammo[p.weapon], getWeapon(p.weapon).magazine, 'municao nao foi restaurada');
    assert.ok(Math.hypot(p.movement.pos.x, p.movement.pos.z) > 20, 'nao voltou ao spawn');
  }
  assert.notEqual(
    h.a.movement.pos.x > 0,
    h.b.movement.pos.x > 0,
    'os dois nasceram do mesmo lado',
  );
});

test('os spawns alternam entre rounds', () => {
  const h = makeRoom(T0);
  h.room.tick(T0);
  const r1 = h.a.movement.pos.x;
  h.room.tick(T0 + 10);
  // forca o proximo round
  (h.room as any).startCountdown(T0 + 20, 2);
  const r2 = h.a.movement.pos.x;
  assert.notEqual(Math.sign(r1), Math.sign(r2), 'o mesmo jogador nasceu no mesmo spawn');
});

test('5 rounds encerram a partida com vencedor', () => {
  const h = makeRoom(T0);
  let t = T0;
  for (let round = 1; round <= GAME.ROUNDS_TO_WIN; round++) {
    h.room.tick(t);
    assert.equal(h.room.phase, MatchPhase.COUNTDOWN, `round ${round} nao entrou em countdown`);
    t += GAME.COUNTDOWN_MS + 20;
    h.room.tick(t);
    assert.equal(h.room.phase, MatchPhase.PLAYING);
    faceOff(h, t);
    h.b.hp = 1;
    h.b.armor = 0;
    fire(h, h.a, t);
    assert.equal(h.room.phase, MatchPhase.ROUND_END);
    t = run(h, t, GAME.ROUND_END_MS + 100);
  }
  assert.equal(h.room.phase, MatchPhase.MATCH_END);
  assert.equal(h.a.score, GAME.ROUNDS_TO_WIN);
  const result = h.of(Events.MATCH_END)[0];
  assert.equal(result.winnerId, h.a.id);
  assert.equal(result.reason, 'ROUNDS');
});

test('em MATCH_END ninguem anda nem atira', () => {
  const h = makeRoom(T0);
  (h.room as any).endMatch(T0, h.a.id, 'ROUNDS');
  faceOff(h, T0);
  h.clear();
  const z0 = h.a.movement.pos.z;
  run(h, T0, 600, () => {
    h.a.pending.push(cmd(h.a, { buttons: Button.FORWARD | Button.FIRE }));
  });
  assert.ok(Math.abs(h.a.movement.pos.z - z0) < 0.01, 'andou no fim da partida');
  assert.equal(h.of(Events.SHOT).length, 0, 'atirou no fim da partida');
});

test('revanche exige os dois jogadores', () => {
  const h = makeRoom(T0);
  (h.room as any).endMatch(T0, h.a.id, 'ROUNDS');
  h.a.score = 5;
  h.b.score = 2;

  h.room.requestRematch(h.a, T0 + 10);
  assert.equal(h.room.phase, MatchPhase.MATCH_END, 'um jogador so nao reinicia a partida');
  assert.equal(h.a.score, 5, 'o placar nao pode zerar antes dos dois aceitarem');

  h.room.requestRematch(h.b, T0 + 20);
  assert.equal(h.room.phase, MatchPhase.WAITING_FOR_PLAYERS);
  assert.equal(h.a.score, 0);
  assert.equal(h.b.score, 0);
  assert.equal(h.room.round, 0);

  h.room.tick(T0 + 30);
  assert.equal(h.room.phase, MatchPhase.COUNTDOWN);
  assert.equal(h.room.round, 1);
});

test('round nao termina duas vezes quando morte e timeout coincidem', () => {
  const h = makeRoom(T0);
  const t = toPlaying(h);
  faceOff(h, t);
  h.b.hp = 1;
  h.b.armor = 0;
  h.room.phaseEndsAt = t; // o tempo do round acabou exatamente agora
  h.clear();
  fire(h, h.a, t + 1);
  assert.equal(h.of(Events.ROUND_END).length, 1, 'dois encerramentos no mesmo tick');
  assert.equal(h.a.score, 1);
});

// ----------------------------------------------------------- desconexao

test('desconectar durante o round entrega a rodada ao adversario', () => {
  const h = makeRoom(T0);
  const t = toPlaying(h);
  h.clear();
  h.room.handleDisconnect('sockA', t);
  const end = h.of(Events.ROUND_END)[0];
  assert.equal(end.reason, 'DISCONNECT');
  assert.equal(end.winnerId, h.b.id);
  assert.equal(h.b.score, 1);
  assert.equal(h.room.phase, MatchPhase.ROUND_END);
});

test('partida pausa esperando reconexao e depois retoma', () => {
  const h = makeRoom(T0);
  let t = toPlaying(h);
  h.room.handleDisconnect('sockA', t);
  t = run(h, t, GAME.ROUND_END_MS + 100);
  assert.equal(h.room.phase, MatchPhase.WAITING_FOR_PLAYERS, 'deveria pausar, nao seguir sozinho');

  h.room.reattach(h.a, 'sockA2');
  h.room.tick(t + 50);
  assert.equal(h.room.phase, MatchPhase.COUNTDOWN, 'nao retomou apos a reconexao');
  assert.equal(h.room.round, 2, 'o round deveria avancar, nao reiniciar do 1');
  assert.equal(h.b.score, 1, 'o placar conquistado tem que sobreviver a reconexao');
});

test('esgotado o tempo de reconexao, a partida e dada por W.O.', () => {
  const h = makeRoom(T0);
  let t = toPlaying(h);
  h.room.handleDisconnect('sockA', t);
  h.clear();
  t = run(h, t, GAME.DISCONNECT_GRACE_MS + 500);
  assert.equal(h.room.phase, MatchPhase.MATCH_END);
  const result = h.of(Events.MATCH_END)[0];
  assert.equal(result.reason, 'FORFEIT');
  assert.equal(result.winnerId, h.b.id);
  assert.equal(h.room.players.length, 1, 'o slot ficou ocupado por um fantasma');
});

// ------------------------------------------------------------- seguranca

test('reenviar o mesmo comando nao gera movimento nem tiro extra', () => {
  const h = makeRoom(T0);
  let t = toPlaying(h);
  faceOff(h, t);
  h.clear();
  const replay = cmd(h.a, { buttons: Button.FIRE | Button.FORWARD, dtMs: 16 });
  for (let i = 0; i < 10; i++) h.a.pending.push({ ...replay });
  h.room.tick(t);
  assert.equal(h.of(Events.SHOT).length, 1, 'o replay do pacote virou varios tiros');
  assert.ok(h.a.movement.pos.z < -3 + 0.1, 'o replay do pacote virou movimento extra');
});

test('inflar comandos nao acelera o jogador (orcamento de tempo)', () => {
  const h = makeRoom(T0);
  let t = toPlaying(h);
  place(h.a, { x: 0, y: 0, z: -20 }, 0, 0, t);
  place(h.b, { x: 0, y: 0, z: -22 }, 0, 0, t);
  const honestStart = { ...h.a.movement.pos };

  // Cheater: 10 comandos de 50ms por tick (10x o tempo real).
  t = run(h, t, 1000, () => {
    for (let i = 0; i < 10; i++) {
      h.a.pending.push(cmd(h.a, { buttons: Button.FORWARD | Button.SPRINT, dtMs: 50 }));
    }
  });
  const traveled = Math.abs(h.a.movement.pos.z - honestStart.z);
  const maxHonest = GAME.PLAYER.SPRINT_SPEED * 1.0 * GAME.NET.TIME_BUDGET_FACTOR + 0.5;
  assert.ok(
    traveled <= maxHonest,
    `andou ${traveled.toFixed(2)}m em 1s (limite honesto ~${maxHonest.toFixed(2)}m)`,
  );
});

test('flood de pacotes de input e barrado', () => {
  const h = makeRoom(T0);
  const t = toPlaying(h);
  let accepted = 0;
  for (let i = 0; i < 200; i++) {
    const before = h.a.pending.length;
    h.room.queueInput(h.a, [cmd(h.a, {})], t);
    if (h.a.pending.length > before) accepted++;
  }
  assert.ok(accepted <= GAME.NET.MAX_INPUT_PACKETS_PER_SEC, `aceitou ${accepted} pacotes em 1s`);
});

test('compensacao de lag: acerta onde o atirador realmente viu o alvo', () => {
  const h = makeRoom(T0);
  let t = toPlaying(h);
  faceOff(h, t);
  h.a.rtt = 200; // rewind = 100 + 110 = 210ms

  // O alvo fica 400ms na mira, construindo historico.
  t = run(h, t, 400);
  // Agora ele "some" da linha de tiro no ultimo instante.
  h.b.movement.pos.x = 16;
  h.room.tick(t);
  h.clear();

  fire(h, h.a, t + 16);
  assert.equal(
    h.of(Events.DAMAGE).filter((d: any) => d.hp >= 0).length,
    1,
    'sem compensacao de lag o jogador com ping alto nunca acerta',
  );
});

test('sem compensacao excessiva: alvo parado ha muito tempo nao e acertado no passado', () => {
  const h = makeRoom(T0);
  let t = toPlaying(h);
  faceOff(h, t);
  h.a.rtt = 200;
  t = run(h, t, 400);
  h.b.movement.pos.x = 16;
  // Passado o teto de rewind, a posicao antiga nao vale mais.
  t = run(h, t, GAME.NET.MAX_REWIND_MS + 200);
  h.clear();
  fire(h, h.a, t + 16);
  assert.equal(h.of(Events.DAMAGE).length, 0, 'acertou um fantasma de 500ms atras');
});

test('dois jogadores nao ocupam o mesmo espaco', () => {
  const h = makeRoom(T0);
  const t = toPlaying(h);
  // Coloca os dois praticamente em cima um do outro.
  place(h.a, { x: 0, y: 0, z: -18 }, 0, 0, t);
  place(h.b, { x: 0.1, y: 0, z: -18 }, 0, 0, t);
  h.room.tick(t + 16);
  const d = Math.hypot(
    h.a.movement.pos.x - h.b.movement.pos.x,
    h.a.movement.pos.z - h.b.movement.pos.z,
  );
  assert.ok(d > GAME.PLAYER.RADIUS, `jogadores sobrepostos (dist=${d.toFixed(3)})`);
});

test('a separacao empurra ate o limite e nao atravessa parede', () => {
  const h = makeRoom(T0);
  const t = toPlaying(h);
  // Encostados na parede oeste (x = -32): o empurrao nao pode vazar.
  place(h.a, { x: -31.5, y: 0, z: 0 }, 0, 0, t);
  place(h.b, { x: -31.4, y: 0, z: 0 }, 0, 0, t);
  for (let i = 0; i < 10; i++) h.room.tick(t + i * 16);
  assert.ok(h.a.movement.pos.x > -32, `jogador A vazou para ${h.a.movement.pos.x}`);
  assert.ok(h.b.movement.pos.x > -32, `jogador B vazou para ${h.b.movement.pos.x}`);
});

test('jogador morto nao empurra o vivo', () => {
  const h = makeRoom(T0);
  const t = toPlaying(h);
  place(h.a, { x: 0, y: 0, z: -18 }, 0, 0, t);
  place(h.b, { x: 0.05, y: 0, z: -18 }, 0, 0, t);
  h.b.alive = false;
  const antes = { ...h.a.movement.pos };
  h.room.tick(t + 16);
  assert.ok(
    Math.abs(h.a.movement.pos.x - antes.x) < 0.01,
    'o corpo do morto empurrou o jogador vivo',
  );
});
