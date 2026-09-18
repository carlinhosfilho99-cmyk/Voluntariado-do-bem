import { CENTRO_ANTIGO, type InputCommand, type Vec3 } from '@bahia/shared';
import { Room, type RoomEmitter } from '../src/Room.js';
import { ServerPlayer } from '../src/Player.js';

export interface Captured {
  event: string;
  payload: any;
}

export interface Harness {
  room: Room;
  a: ServerPlayer;
  b: ServerPlayer;
  events: Captured[];
  /** Eventos de um tipo, na ordem em que sairam. */
  of(event: string): any[];
  clear(): void;
}

const seqs = new WeakMap<ServerPlayer, number>();

export function cmd(p: ServerPlayer, over: Partial<InputCommand> = {}): InputCommand {
  const next = (seqs.get(p) ?? 0) + 1;
  seqs.set(p, next);
  return {
    seq: next,
    dtMs: 1000 / 60,
    buttons: 0,
    yaw: p.yaw,
    pitch: p.pitch,
    weapon: p.weapon,
    ...over,
  };
}

export function makeRoom(startAt = 1_000_000): Harness {
  const events: Captured[] = [];
  const emitter: RoomEmitter = {
    toRoom: (_code, event, payload) => events.push({ event, payload }),
    toSocket: (_sid, event, payload) => events.push({ event, payload }),
  };
  const room = new Room('BAHTST', emitter, startAt);
  const a = new ServerPlayer('aaaa', 'a'.repeat(32), 'Carlos');
  const b = new ServerPlayer('bbbb', 'b'.repeat(32), 'Amigo');
  room.addPlayer(a, 'sockA', startAt);
  room.addPlayer(b, 'sockB', startAt);
  return {
    room,
    a,
    b,
    events,
    of: (event: string) => events.filter((e) => e.event === event).map((e) => e.payload),
    clear: () => {
      events.length = 0;
    },
  };
}

/** Avanca o tempo em passos de tick, opcionalmente injetando inputs por tick. */
export function run(
  h: Harness,
  fromMs: number,
  durationMs: number,
  onTick?: (t: number) => void,
): number {
  const step = 1000 / 60;
  let t = fromMs;
  const end = fromMs + durationMs;
  while (t <= end) {
    onTick?.(t);
    h.room.tick(t);
    t += step;
  }
  return t;
}

export function place(
  p: ServerPlayer,
  pos: Vec3,
  yaw = 0,
  pitch = 0,
  now = 1_000_000,
): void {
  p.movement.pos = { ...pos };
  p.movement.vel = { x: 0, y: 0, z: 0 };
  p.movement.onGround = true;
  p.yaw = yaw;
  p.pitch = pitch;
  // Teleporte: o passado deixa de valer para compensacao de lag.
  p.resetHistory(now);
}

export const SPAWNS = CENTRO_ANTIGO.spawns;
