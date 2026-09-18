import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server, type Socket } from 'socket.io';
import { Events, GAME, RoomErrorCode } from '@bahia/shared';
import { RoomManager, roomError } from './RoomManager.js';
import type { RoomEmitter } from './Room.js';
import { sanitizeCode, sanitizeCommands, sanitizeName, sanitizeToken } from './validation.js';
import { log } from './logger.js';

const PORT = Number(process.env.PORT ?? 3001);
const RAW_ORIGINS = process.env.CORS_ORIGIN ?? '*';
const ORIGINS = RAW_ORIGINS === '*' ? '*' : RAW_ORIGINS.split(',').map((o) => o.trim());
const SERVE_CLIENT = process.env.SERVE_CLIENT !== 'false';

const here = path.dirname(fileURLToPath(import.meta.url));
/**
 * O servidor roda tanto de src/ (tsx, desenvolvimento) quanto de dist/
 * (producao), e em alguns deploys o cliente e copiado para junto do servidor.
 * Procurar em vez de assumir evita o 404 silencioso mais chato do deploy.
 */
function acharClientDist(): string | null {
  const candidatos = [
    process.env.CLIENT_DIST,
    path.resolve(here, '../../client/dist'),
    path.resolve(here, '../../../client/dist'),
    path.resolve(process.cwd(), 'client/dist'),
    path.resolve(process.cwd(), '../client/dist'),
    path.resolve(here, '../public'),
  ].filter((c): c is string => typeof c === 'string' && c.length > 0);
  for (const dir of candidatos) {
    if (fs.existsSync(path.join(dir, 'index.html'))) return dir;
  }
  return null;
}
const clientDist = acharClientDist();

export interface StartedServer {
  port: number;
  httpServer: http.Server;
  io: Server;
  manager: RoomManager;
  close(): Promise<void>;
}

export function createServer(port = PORT): Promise<StartedServer> {
  const app = express();
  const httpServer = http.createServer(app);
  const io = new Server(httpServer, {
    cors: { origin: ORIGINS, methods: ['GET', 'POST'] },
    // Jogo de acao: sem polling longo, WebSocket direto quando possivel.
    transports: ['websocket', 'polling'],
    pingInterval: 10000,
    pingTimeout: 12000,
  });

  const emitter: RoomEmitter = {
    toRoom: (code, event, payload) => io.to(code).emit(event, payload),
    toSocket: (socketId, event, payload) => io.to(socketId).emit(event, payload),
  };
  const manager = new RoomManager(emitter);

  app.get('/health', (_req, res) => {
    res.json({ ok: true, ...manager.stats(), uptime: Math.round(process.uptime()) });
  });

  if (SERVE_CLIENT && clientDist) {
    log.info('SERVER', `servindo o cliente de ${clientDist}`);
    app.use(express.static(clientDist));
    // SPA: /join/BAH123 tem que servir o index, nao 404.
    app.get(/^\/(?!health).*/, (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'), (err) => {
        if (err) res.status(404).send('Cliente nao compilado. Rode: npm run build');
      });
    });
  } else if (SERVE_CLIENT) {
    log.warn('SERVER', 'client/dist nao encontrado - rodando so como backend de jogo');
    app.get('/', (_req, res) => {
      res
        .status(503)
        .send('Cliente nao compilado. Rode "npm run build" ou use o Vite em :5173.');
    });
  }

  io.on('connection', (socket: Socket) => {
    log.debug('NETWORK', `socket conectado ${socket.id}`);
    const ip = String(socket.handshake.address ?? 'unknown');

    // --- medicao de RTT PELO SERVIDOR (o cliente nao consegue inflar) ---
    let probeId = 0;
    const probe = setInterval(() => {
      const player = manager.roomOfSocket(socket.id)?.findBySocket(socket.id);
      probeId++;
      if (player) {
        player.lastProbeId = probeId;
        player.lastProbeSentAt = Date.now();
      }
      socket.emit(Events.PONG, { id: probeId, rtt: player?.rtt ?? 0 });
    }, 1000);

    socket.on(Events.PING, (payload: unknown) => {
      const player = manager.roomOfSocket(socket.id)?.findBySocket(socket.id);
      if (!player) return;
      const id = (payload as { id?: number } | null)?.id;
      if (typeof id !== 'number' || id !== player.lastProbeId) return;
      const rtt = Date.now() - player.lastProbeSentAt;
      // Media movel: um pico isolado nao deve mudar a compensacao de lag.
      player.rtt = player.rtt === 0 ? rtt : Math.round(player.rtt * 0.7 + rtt * 0.3);
      player.lastProbeId = 0;
    });

    socket.on(Events.ROOM_CREATE, (payload: unknown) => {
      const name = sanitizeName((payload as { name?: unknown } | null)?.name);
      if (!name) {
        socket.emit(Events.ROOM_ERROR, roomError(RoomErrorCode.INVALID_NAME));
        return;
      }
      const result = manager.createRoom(socket.id, name, ip, Date.now());
      if (!result.ok) {
        socket.emit(Events.ROOM_ERROR, result.error);
        return;
      }
      socket.join(result.room.code);
      result.room.broadcastRoomState();
    });

    socket.on(Events.ROOM_JOIN, (payload: unknown) => {
      const body = (payload ?? {}) as Record<string, unknown>;
      const code = sanitizeCode(body.code);
      const name = sanitizeName(body.name);
      const token = sanitizeToken(body.token);
      if (!code) {
        socket.emit(Events.ROOM_ERROR, roomError(RoomErrorCode.INVALID_CODE));
        return;
      }
      if (!name) {
        socket.emit(Events.ROOM_ERROR, roomError(RoomErrorCode.INVALID_NAME));
        return;
      }
      const result = manager.joinRoom(socket.id, code, name, token, Date.now());
      if (!result.ok) {
        socket.emit(Events.ROOM_ERROR, result.error);
        return;
      }
      socket.join(result.room.code);
      result.room.broadcastRoomState();
    });

    socket.on(Events.INPUT, (payload: unknown) => {
      const room = manager.roomOfSocket(socket.id);
      if (!room) return;
      const player = room.findBySocket(socket.id);
      if (!player) return;
      const commands = sanitizeCommands((payload as { c?: unknown } | null)?.c);
      if (commands.length === 0) return;
      room.queueInput(player, commands, Date.now());
    });

    socket.on(Events.REMATCH, () => {
      const room = manager.roomOfSocket(socket.id);
      const player = room?.findBySocket(socket.id);
      if (room && player) room.requestRematch(player, Date.now());
    });

    socket.on(Events.ROOM_LEAVE, () => {
      manager.handleDisconnect(socket.id, Date.now());
      socket.rooms.forEach((r) => {
        if (r !== socket.id) socket.leave(r);
      });
    });

    socket.on('disconnect', (reason) => {
      clearInterval(probe);
      log.debug('NETWORK', `socket ${socket.id} saiu (${reason})`);
      manager.handleDisconnect(socket.id, Date.now());
    });

    socket.on('error', (err) => log.error('NETWORK', `erro no socket ${socket.id}`, err));
  });

  const loop = setInterval(() => manager.tick(Date.now()), 1000 / GAME.TICK_RATE);

  return new Promise((resolve) => {
    httpServer.listen(port, () => {
      const actual = (httpServer.address() as { port: number }).port;
      log.info('SERVER', `BAHIA STRIKE ouvindo na porta ${actual}`);
      resolve({
        port: actual,
        httpServer,
        io,
        manager,
        close: async () => {
          clearInterval(loop);
          await io.close();
          await new Promise<void>((done) => httpServer.close(() => done()));
        },
      });
    });
  });
}

// Só sobe sozinho quando executado direto (os testes importam createServer).
const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  createServer().catch((err) => {
    log.error('SERVER', 'falha ao iniciar', err);
    process.exit(1);
  });
  process.on('unhandledRejection', (err) => log.error('SERVER', 'unhandledRejection', err));
  process.on('uncaughtException', (err) => log.error('SERVER', 'uncaughtException', err));
}
