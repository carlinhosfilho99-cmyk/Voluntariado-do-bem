import { randomBytes } from 'node:crypto';
import { GAME, MatchPhase, RoomErrorCode, type RoomErrorMessage } from '@bahia/shared';
import { Room, type RoomEmitter } from './Room.js';
import { ServerPlayer } from './Player.js';
import { CODE_ALPHABET } from './validation.js';
import { log } from './logger.js';

export type JoinResult =
  | { ok: true; room: Room; player: ServerPlayer; reconnected: boolean }
  | { ok: false; error: RoomErrorMessage };

const ERRORS: Record<RoomErrorCode, string> = {
  [RoomErrorCode.NOT_FOUND]: 'Essa sala nao existe. Confira o codigo.',
  [RoomErrorCode.FULL]: 'A sala ja esta cheia.',
  [RoomErrorCode.INVALID_CODE]: 'Codigo invalido. Use o formato BAH123.',
  [RoomErrorCode.INVALID_NAME]: 'Escolha um nome com pelo menos 1 caractere.',
  [RoomErrorCode.ALREADY_IN_ROOM]: 'Voce ja esta em uma sala.',
  [RoomErrorCode.RATE_LIMITED]: 'Muitas tentativas. Aguarde alguns segundos.',
  [RoomErrorCode.MATCH_IN_PROGRESS]: 'Essa partida ja comecou.',
  [RoomErrorCode.INTERNAL]: 'Erro interno do servidor. Tente novamente.',
};

export function roomError(code: RoomErrorCode): RoomErrorMessage {
  return { code, message: ERRORS[code] };
}

function randomCode(): string {
  const bytes = randomBytes(GAME.ROOM.CODE_DIGITS);
  let suffix = '';
  for (let i = 0; i < GAME.ROOM.CODE_DIGITS; i++) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return GAME.ROOM.CODE_PREFIX + suffix;
}

export class RoomManager {
  private rooms = new Map<string, Room>();
  private socketToRoom = new Map<string, string>();
  private createAttempts = new Map<string, { windowStart: number; count: number }>();
  private readonly emitter: RoomEmitter;

  constructor(emitter: RoomEmitter) {
    this.emitter = emitter;
  }

  get size(): number {
    return this.rooms.size;
  }

  getRoom(code: string): Room | undefined {
    return this.rooms.get(code);
  }

  roomOfSocket(socketId: string): Room | undefined {
    const code = this.socketToRoom.get(socketId);
    return code ? this.rooms.get(code) : undefined;
  }

  /** Limita criacao de salas por IP - uma aba maliciosa nao derruba o servidor. */
  private rateLimited(key: string, now: number): boolean {
    const entry = this.createAttempts.get(key);
    if (!entry || now - entry.windowStart > 10000) {
      this.createAttempts.set(key, { windowStart: now, count: 1 });
      return false;
    }
    entry.count++;
    return entry.count > 8;
  }

  createRoom(
    socketId: string,
    name: string,
    ip: string,
    now: number,
  ): JoinResult {
    if (this.rateLimited(ip, now)) return { ok: false, error: roomError(RoomErrorCode.RATE_LIMITED) };
    if (this.rooms.size >= GAME.ROOM.MAX_ROOMS) {
      return { ok: false, error: roomError(RoomErrorCode.INTERNAL) };
    }
    if (this.socketToRoom.has(socketId)) {
      return { ok: false, error: roomError(RoomErrorCode.ALREADY_IN_ROOM) };
    }

    let code = randomCode();
    let guard = 0;
    while (this.rooms.has(code)) {
      code = randomCode();
      if (++guard > 200) return { ok: false, error: roomError(RoomErrorCode.INTERNAL) };
    }

    const room = new Room(code, this.emitter, now);
    this.rooms.set(code, room);
    log.info('ROOM', `Sala criada: ${code}`);

    const player = new ServerPlayer(newId(), newToken(), name);
    room.addPlayer(player, socketId, now);
    this.socketToRoom.set(socketId, code);
    return { ok: true, room, player, reconnected: false };
  }

  joinRoom(
    socketId: string,
    code: string,
    name: string,
    token: string | null,
    now: number,
  ): JoinResult {
    const room = this.rooms.get(code);
    if (!room) return { ok: false, error: roomError(RoomErrorCode.NOT_FOUND) };

    // Reconexao: o token identifica a sessao, nao o socket.
    if (token) {
      const existing = room.findByToken(token);
      if (existing) {
        const oldSocket = existing.socketId;
        if (oldSocket) this.socketToRoom.delete(oldSocket);
        room.reattach(existing, socketId);
        if (name) existing.name = name;
        this.socketToRoom.set(socketId, code);
        return { ok: true, room, player: existing, reconnected: true };
      }
    }

    if (this.socketToRoom.has(socketId)) {
      return { ok: false, error: roomError(RoomErrorCode.ALREADY_IN_ROOM) };
    }
    if (room.isFull) return { ok: false, error: roomError(RoomErrorCode.FULL) };

    const player = new ServerPlayer(newId(), newToken(), name);
    room.addPlayer(player, socketId, now);
    this.socketToRoom.set(socketId, code);
    return { ok: true, room, player, reconnected: false };
  }

  handleDisconnect(socketId: string, now: number): void {
    const room = this.roomOfSocket(socketId);
    this.socketToRoom.delete(socketId);
    if (!room) return;
    room.handleDisconnect(socketId, now);
    room.broadcastRoomState();
  }

  /** Um unico laco global para todas as salas - previsivel e barato. */
  tick(now: number): void {
    for (const [code, room] of this.rooms) {
      try {
        room.tick(now);
      } catch (err) {
        log.error('SERVER', `Falha no tick da sala ${code}`, err);
      }
      const empty = room.players.length === 0 || room.players.every((p) => !p.connected);
      if (empty) {
        if (room.emptySince === 0) room.emptySince = now;
        if (now - room.emptySince > GAME.ROOM.EMPTY_TTL_MS) {
          this.rooms.delete(code);
          log.info('ROOM', `Sala ${code} destruida (vazia)`);
        }
      } else if (room.emptySince !== 0) {
        room.emptySince = 0;
      }
    }
  }

  stats(): { rooms: number; players: number; playing: number } {
    let players = 0;
    let playing = 0;
    for (const room of this.rooms.values()) {
      players += room.players.filter((p) => p.connected).length;
      if (room.phase === MatchPhase.PLAYING) playing++;
    }
    return { rooms: this.rooms.size, players, playing };
  }
}

function newId(): string {
  return randomBytes(8).toString('hex');
}

function newToken(): string {
  return randomBytes(16).toString('hex');
}
