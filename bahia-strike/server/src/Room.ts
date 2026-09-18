import {
  Button,
  CENTRO_ANTIGO,
  CollisionWorld,
  Events,
  GAME,
  HitRegion,
  MatchPhase,
  applyDamage,
  applyInput,
  computeDamage,
  dirFromAngles,
  getWeapon,
  makeRng,
  playerAABB,
  raycastWorld,
  rayPlayer,
  clamp,
  type DamageEvent,
  type DeathEvent,
  type InputCommand,
  type MatchResult,
  type RoomStateMessage,
  type RoundEndEvent,
  type ShotEvent,
  type ShotImpact,
  type Vec3,
  type WorldSnapshot,
} from '@bahia/shared';
import { ServerPlayer } from './Player.js';
import { log } from './logger.js';

/** Mundo de colisao e estatico e identico para todas as salas - uma instancia so. */
export const WORLD = new CollisionWorld(CENTRO_ANTIGO.boxes);

/** Tempo de saque ao trocar de arma. Impede quickswap infinito. */
const EQUIP_MS = 250;

export interface RoomEmitter {
  toRoom(code: string, event: string, payload: unknown): void;
  toSocket(socketId: string, event: string, payload: unknown): void;
}

function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export class Room {
  readonly code: string;
  readonly createdAt: number;
  players: ServerPlayer[] = [];
  phase: MatchPhase = MatchPhase.WAITING_FOR_PLAYERS;
  phaseEndsAt = 0;
  round = 0;
  hostId = '';
  emptySince = 0;

  private lastSnapshotAt = 0;
  private readonly emitter: RoomEmitter;

  constructor(code: string, emitter: RoomEmitter, now: number) {
    this.code = code;
    this.emitter = emitter;
    this.createdAt = now;
    this.emptySince = now;
  }

  // ---------------------------------------------------------------- jogadores

  get connectedCount(): number {
    return this.players.filter((p) => p.connected).length;
  }

  get isFull(): boolean {
    return this.players.length >= GAME.ROOM.MAX_PLAYERS;
  }

  findByToken(token: string): ServerPlayer | undefined {
    return this.players.find((p) => p.token === token);
  }

  findBySocket(socketId: string): ServerPlayer | undefined {
    return this.players.find((p) => p.socketId === socketId);
  }

  addPlayer(player: ServerPlayer, socketId: string, now: number): void {
    player.slotIndex = this.players.length;
    player.socketId = socketId;
    player.connected = true;
    const spawn = CENTRO_ANTIGO.spawns[player.slotIndex % CENTRO_ANTIGO.spawns.length];
    player.respawn(spawn, now);
    this.players.push(player);
    if (!this.hostId) this.hostId = player.id;
    this.emptySince = 0;
    log.info('ROOM', `${this.code}: ${player.name} entrou (${this.players.length}/2)`);
  }

  /** Reconexao: o slot e o placar continuam; so o socket muda. */
  reattach(player: ServerPlayer, socketId: string): void {
    if (player.socketId && player.socketId !== socketId) {
      // Mesma sessao aberta em outra aba: a aba antiga perde o controle.
      this.emitter.toSocket(player.socketId, Events.ROOM_ERROR, {
        code: 'ALREADY_IN_ROOM',
        message: 'Sua sessao foi aberta em outra aba.',
      });
    }
    player.socketId = socketId;
    player.connected = true;
    player.disconnectedAt = 0;
    player.pending.length = 0;
    this.emptySince = 0;
    log.info('NETWORK', `${this.code}: ${player.name} reconectou`);
  }

  handleDisconnect(socketId: string, now: number): ServerPlayer | undefined {
    const p = this.findBySocket(socketId);
    if (!p) return undefined;
    p.connected = false;
    p.socketId = null;
    p.disconnectedAt = now;
    p.pending.length = 0;
    log.info('NETWORK', `${this.code}: ${p.name} desconectou`);

    if (this.phase === MatchPhase.PLAYING || this.phase === MatchPhase.COUNTDOWN) {
      const other = this.players.find((o) => o.id !== p.id && o.connected);
      // O round fica com quem continuou de pe - sair da partida nao e escapatoria.
      this.forceRoundEnd(other?.id ?? null, 'DISCONNECT', now);
    }
    if (this.connectedCount === 0) this.emptySince = now;
    return p;
  }

  // -------------------------------------------------------------------- input

  queueInput(player: ServerPlayer, commands: InputCommand[], now: number): void {
    if (!player.acceptPacket(now)) {
      log.warn('SECURITY', `${this.code}: flood de input de ${player.name}`);
      return;
    }
    for (const c of commands) {
      if (player.pending.length >= GAME.NET.MAX_COMMANDS_PER_PACKET * 2) break;
      player.pending.push(c);
    }
  }

  requestRematch(player: ServerPlayer, now: number): void {
    if (this.phase !== MatchPhase.MATCH_END) return;
    player.wantsRematch = true;
    const all = this.players.length === GAME.ROOM.MAX_PLAYERS &&
      this.players.every((p) => p.wantsRematch && p.connected);
    this.broadcastRoomState();
    if (all) {
      for (const p of this.players) {
        p.score = 0;
        p.wantsRematch = false;
      }
      this.round = 0;
      this.phase = MatchPhase.WAITING_FOR_PLAYERS;
      this.phaseEndsAt = 0;
      log.info('GAME', `${this.code}: revanche aceita pelos dois jogadores`);
      this.broadcastRoomState();
    }
  }

  // --------------------------------------------------------------------- tick

  tick(now: number): void {
    this.expireDisconnected(now);

    const frozen = this.phase !== MatchPhase.PLAYING;
    // Congelado no inicio do tick: permite "troca" quando os dois se matam
    // praticamente ao mesmo tempo, em vez de o primeiro processado sempre vencer.
    const aliveAtTickStart = new Map(this.players.map((p) => [p.id, p.alive]));

    for (const p of this.players) this.processPlayer(p, now, frozen, aliveAtTickStart);
    this.separatePlayers();
    for (const p of this.players) p.recordHistory(now);

    switch (this.phase) {
      case MatchPhase.WAITING_FOR_PLAYERS:
        if (this.connectedCount === GAME.ROOM.MAX_PLAYERS) {
          this.startCountdown(now, this.round + 1);
        }
        break;

      case MatchPhase.COUNTDOWN:
        if (now >= this.phaseEndsAt) {
          this.phase = MatchPhase.PLAYING;
          this.phaseEndsAt = now + GAME.ROUND_TIME_MS;
          log.info('GAME', `${this.code}: round ${this.round} iniciado`);
          this.broadcastRoomState();
        }
        break;

      case MatchPhase.PLAYING:
        this.resolveDeaths(now);
        if (this.phase === MatchPhase.PLAYING && now >= this.phaseEndsAt) {
          this.forceRoundEnd(null, 'TIMEOUT', now);
        }
        break;

      case MatchPhase.ROUND_END:
        if (now >= this.phaseEndsAt) this.advanceRound(now);
        break;

      case MatchPhase.MATCH_END:
        break;
    }

    if (now - this.lastSnapshotAt >= 1000 / GAME.SNAPSHOT_RATE) {
      this.lastSnapshotAt = now;
      this.sendSnapshot(now);
    }
  }

  /**
   * Impede que dois jogadores ocupem o mesmo espaco.
   *
   * A separacao e feita SO no servidor, de proposito. O cliente enxerga o
   * adversario com ~110ms de atraso (interpolacao); se ele tentasse prever essa
   * colisao, preveria contra uma posicao que ja mudou e o resultado seria
   * rubber-band constante em qualquer encontro. Empurrando so aqui, o erro
   * aparece como uma correcao pequena, que a suavizacao do cliente absorve, e
   * acontece apenas nos poucos ticks em que os corpos de fato se sobrepoem.
   */
  private separatePlayers(): void {
    const R = GAME.PLAYER.RADIUS;
    const H = GAME.PLAYER.HEIGHT;
    for (let i = 0; i < this.players.length; i++) {
      for (let j = i + 1; j < this.players.length; j++) {
        const a = this.players[i];
        const b = this.players[j];
        if (!a.alive || !b.alive) continue;

        // Sem sobreposicao vertical nao ha do que se separar (um esta em cima).
        if (a.movement.pos.y + H <= b.movement.pos.y) continue;
        if (b.movement.pos.y + H <= a.movement.pos.y) continue;

        let dx = b.movement.pos.x - a.movement.pos.x;
        let dz = b.movement.pos.z - a.movement.pos.z;
        let dist = Math.hypot(dx, dz);
        const minDist = R * 2;
        if (dist >= minDist) continue;

        if (dist < 1e-4) {
          // Exatamente sobrepostos: escolhe um eixo qualquer, mas deterministico.
          dx = 1;
          dz = 0;
          dist = 1;
        }
        const push = (minDist - dist) / 2 + 1e-3;
        const nx = (dx / dist) * push;
        const nz = (dz / dist) * push;
        a.movement.pos.x -= nx;
        a.movement.pos.z -= nz;
        b.movement.pos.x += nx;
        b.movement.pos.z += nz;

        // Empurrar para dentro de parede seria pior que a sobreposicao.
        unstickFromWall(a.movement.pos, nx, nz, +1);
        unstickFromWall(b.movement.pos, nx, nz, -1);
      }
    }
  }

  private expireDisconnected(now: number): void {
    const gone = this.players.filter(
      (p) => !p.connected && p.disconnectedAt > 0 && now - p.disconnectedAt > GAME.DISCONNECT_GRACE_MS,
    );
    if (gone.length === 0) return;
    for (const p of gone) {
      log.info('ROOM', `${this.code}: ${p.name} removido (tempo de reconexao esgotado)`);
    }
    this.players = this.players.filter((p) => !gone.includes(p));
    this.players.forEach((p, i) => {
      p.slotIndex = i;
    });

    if (this.players.length === 0) {
      this.emptySince = now;
      return;
    }
    if (this.phase !== MatchPhase.MATCH_END) {
      const survivor = this.players.find((p) => p.connected) ?? null;
      this.endMatch(now, survivor?.id ?? null, 'FORFEIT');
    }
    if (!this.players.some((p) => p.id === this.hostId)) {
      this.hostId = this.players[0]?.id ?? '';
    }
    this.broadcastRoomState();
  }

  private processPlayer(
    p: ServerPlayer,
    now: number,
    frozen: boolean,
    aliveAtTickStart: Map<string, boolean>,
  ): void {
    if (p.reloadEndsAt > 0 && now >= p.reloadEndsAt) this.finishReload(p);

    const commands = p.pending;
    p.pending = [];
    const canAct = !frozen && p.alive;

    for (const cmd of commands) {
      // Replay de pacote nao pode virar movimento ou tiro extra.
      if (cmd.seq <= p.lastProcessedSeq) continue;
      p.lastProcessedSeq = cmd.seq;
      // Fora do orcamento: confirma o seq (para a reconciliacao andar) mas
      // nao simula. Um speed-hacker perde os comandos excedentes.
      if (!p.consumeBudget(now, cmd.dtMs)) continue;

      p.yaw = cmd.yaw;
      p.pitch = cmd.pitch;

      const flags = applyInput(p.movement, cmd, WORLD, !canAct);
      if (flags.fellOutOfWorld && p.alive && this.phase === MatchPhase.PLAYING) {
        p.hp = 0;
        p.pendingDeath = { killerId: null, region: null, weapon: null };
      }

      // Gatilho e rastreado sempre: segurar o botao durante o countdown NAO
      // deve virar um disparo automatico no "GO".
      const firePressed = (cmd.buttons & Button.FIRE) !== 0;
      const wasHeld = p.fireHeld;
      p.fireHeld = firePressed;

      if (!canAct) continue;

      if (cmd.weapon !== p.weapon) this.switchWeapon(p, cmd.weapon, now);
      if (cmd.buttons & Button.RELOAD) this.tryReload(p, now);

      const weapon = getWeapon(p.weapon);
      const edge = firePressed && (weapon.automatic || !wasHeld);
      if (edge && aliveAtTickStart.get(p.id)) this.tryFire(p, cmd, now);
    }
  }

  private switchWeapon(p: ServerPlayer, slot: number, now: number): void {
    if (slot === p.weapon) return;
    p.weapon = slot;
    // Trocar de arma CANCELA a recarga (regra unica, valida nos dois lados).
    p.reloadEndsAt = 0;
    p.spread = 0;
    p.nextFireAt = Math.max(p.nextFireAt, now + EQUIP_MS);
  }

  private tryReload(p: ServerPlayer, now: number): void {
    if (p.reloadEndsAt > 0) return;
    const w = getWeapon(p.weapon);
    if (p.ammo[p.weapon] >= w.magazine) return;
    if (p.reserve[p.weapon] <= 0) return;
    p.reloadEndsAt = now + w.reloadMs;
  }

  private finishReload(p: ServerPlayer): void {
    const w = getWeapon(p.weapon);
    const need = w.magazine - p.ammo[p.weapon];
    const take = Math.min(need, p.reserve[p.weapon]);
    p.ammo[p.weapon] += take;
    p.reserve[p.weapon] -= take;
    p.reloadEndsAt = 0;
    p.spread = 0;
  }

  // --------------------------------------------------------------------- tiro

  private tryFire(p: ServerPlayer, cmd: InputCommand, now: number): void {
    const w = getWeapon(p.weapon);
    if (now < p.nextFireAt) return;
    if (p.reloadEndsAt > 0) return;
    if (p.ammo[p.weapon] <= 0) return;

    p.ammo[p.weapon] -= 1;
    p.nextFireAt = now + w.fireIntervalMs;

    const spread = p.currentSpread(now);
    const rng = makeRng(hashId(p.id) ^ (p.shotCounter * 2654435761));
    p.registerShot(now);

    const origin: Vec3 = {
      x: p.movement.pos.x,
      y: p.movement.pos.y + GAME.PLAYER.EYE_HEIGHT,
      z: p.movement.pos.z,
    };
    const aim = dirFromAngles(cmd.yaw, cmd.pitch);

    // Compensacao de lag: o alvo e testado onde o atirador REALMENTE o viu.
    const rewind = clamp(p.rtt / 2 + GAME.NET.INTERP_DELAY_MS, 0, GAME.NET.MAX_REWIND_MS);
    const rewindTime = now - rewind;

    const impacts: ShotImpact[] = [];
    let hitPlayer = false;

    for (let pellet = 0; pellet < w.pellets; pellet++) {
      const dir = perturb(aim, spread, rng);
      const worldHit = raycastWorld(WORLD, origin, dir, w.range);
      // O alcance util termina na primeira parede: e isto que impede wallbang.
      const maxDist = worldHit ? worldHit.t : w.range;

      let end: Vec3 = worldHit
        ? worldHit.point
        : { x: origin.x + dir.x * w.range, y: origin.y + dir.y * w.range, z: origin.z + dir.z * w.range };
      let kind: ShotImpact['kind'] = worldHit ? 'WALL' : 'AIR';

      let bestHit: { target: ServerPlayer; t: number; region: HitRegion; point: Vec3 } | null = null;
      for (const target of this.players) {
        if (target.id === p.id || !target.alive) continue;
        const pastPos = target.positionAt(rewindTime);
        const hit = rayPlayer(origin, dir, maxDist, pastPos);
        if (hit && (!bestHit || hit.t < bestHit.t)) {
          bestHit = { target, t: hit.t, region: hit.region, point: hit.point };
        }
      }

      if (bestHit) {
        end = bestHit.point;
        kind = 'PLAYER';
        hitPlayer = true;
        this.applyHit(p, bestHit.target, w.slot, bestHit.region, bestHit.t);
      }
      impacts.push({ p: end, kind });
    }

    const shot: ShotEvent = { shooterId: p.id, weapon: p.weapon, origin, impacts, hitPlayer };
    this.emitter.toRoom(this.code, Events.SHOT, shot);
  }

  private applyHit(
    attacker: ServerPlayer,
    target: ServerPlayer,
    weaponSlot: number,
    region: HitRegion,
    distance: number,
  ): void {
    const w = getWeapon(weaponSlot);
    const amount = computeDamage(w, region, distance);
    const out = applyDamage({ hp: target.hp, armor: target.armor }, amount);
    target.hp = out.hp;
    target.armor = out.armor;

    const dmg: DamageEvent = {
      targetId: target.id,
      attackerId: attacker.id,
      amount: out.hpLost,
      hp: out.hp,
      armor: out.armor,
      region,
      weapon: weaponSlot,
    };
    // O alvo recebe os numeros reais; o atacante recebe so a confirmacao.
    if (target.socketId) this.emitter.toSocket(target.socketId, Events.DAMAGE, dmg);
    if (attacker.socketId) {
      this.emitter.toSocket(attacker.socketId, Events.DAMAGE, { ...dmg, hp: -1, armor: -1 });
    }

    if (out.killed && target.alive && !target.pendingDeath) {
      // A morte so e efetivada no fim do tick - e o que permite empate honesto.
      target.pendingDeath = { killerId: attacker.id, region, weapon: weaponSlot };
    }
  }

  // ------------------------------------------------------------------- rounds

  private resolveDeaths(now: number): void {
    const dead = this.players.filter((p) => p.alive && p.hp <= 0);
    if (dead.length === 0) return;

    const trade = dead.length >= this.players.length && this.players.length > 1;
    for (const victim of dead) {
      victim.alive = false;
      victim.movement.vel.x = 0;
      victim.movement.vel.z = 0;
      const info = victim.pendingDeath;
      const event: DeathEvent = {
        victimId: victim.id,
        killerId: info?.killerId ?? null,
        region: (info?.region as HitRegion | null) ?? null,
        weapon: info?.weapon ?? null,
        trade,
      };
      victim.pendingDeath = null;
      log.info(
        'GAME',
        `${this.code}: ${victim.name} eliminado${event.killerId ? '' : ' (sem abatedor)'}`,
      );
      this.emitter.toRoom(this.code, Events.DEATH, event);
    }

    if (trade) {
      this.forceRoundEnd(null, 'TRADE', now);
    } else {
      const survivor = this.players.find((p) => p.alive);
      this.forceRoundEnd(survivor?.id ?? null, 'KILL', now);
    }
  }

  /**
   * Unico caminho para terminar um round. A guarda de fase impede que duas
   * causas simultaneas (morte + timeout, morte + desconexao) contem dois rounds.
   */
  private forceRoundEnd(
    winnerId: string | null,
    reason: RoundEndEvent['reason'],
    now: number,
  ): void {
    if (this.phase !== MatchPhase.PLAYING && this.phase !== MatchPhase.COUNTDOWN) return;

    if (winnerId) {
      const winner = this.players.find((p) => p.id === winnerId);
      if (winner) winner.score += 1;
    }
    this.phase = MatchPhase.ROUND_END;
    this.phaseEndsAt = now + GAME.ROUND_END_MS;

    const event: RoundEndEvent = {
      round: this.round,
      winnerId,
      scores: this.scoreMap(),
      reason,
    };
    log.info('GAME', `${this.code}: round ${this.round} finalizado (${reason})`);
    this.emitter.toRoom(this.code, Events.ROUND_END, event);
    this.broadcastRoomState();
  }

  private advanceRound(now: number): void {
    const best = Math.max(0, ...this.players.map((p) => p.score));
    if (best >= GAME.ROUNDS_TO_WIN || this.round >= GAME.MAX_ROUNDS) {
      const leaders = this.players.filter((p) => p.score === best);
      this.endMatch(now, leaders.length === 1 ? leaders[0].id : null, 'ROUNDS');
      return;
    }
    if (this.connectedCount < GAME.ROOM.MAX_PLAYERS) {
      // Falta gente: a partida fica pausada esperando reconexao (ou o W.O.).
      this.phase = MatchPhase.WAITING_FOR_PLAYERS;
      this.phaseEndsAt = 0;
      this.broadcastRoomState();
      return;
    }
    this.startCountdown(now, this.round + 1);
  }

  private startCountdown(now: number, round: number): void {
    this.round = round;
    this.players.forEach((p, i) => {
      // Spawns alternam a cada round: ninguem fica preso no "lado ruim".
      const spawnIndex = (i + round) % CENTRO_ANTIGO.spawns.length;
      p.respawn(CENTRO_ANTIGO.spawns[spawnIndex], now);
    });
    this.phase = MatchPhase.COUNTDOWN;
    this.phaseEndsAt = now + GAME.COUNTDOWN_MS;
    log.info('GAME', `${this.code}: countdown do round ${round}`);
    this.broadcastRoomState();
  }

  private endMatch(now: number, winnerId: string | null, reason: MatchResult['reason']): void {
    this.phase = MatchPhase.MATCH_END;
    this.phaseEndsAt = 0;
    for (const p of this.players) p.wantsRematch = false;
    const result: MatchResult = { winnerId, scores: this.scoreMap(), reason };
    log.info('GAME', `${this.code}: partida finalizada (${reason})`);
    this.emitter.toRoom(this.code, Events.MATCH_END, result);
    this.broadcastRoomState();
  }

  private scoreMap(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const p of this.players) out[p.id] = p.score;
    return out;
  }

  // ------------------------------------------------------------------- saidas

  private sendSnapshot(now: number): void {
    const snap: WorldSnapshot = {
      t: now,
      phase: this.phase,
      phaseEndsAt: this.phaseEndsAt,
      round: this.round,
      players: this.players.map((p) => p.toSnapshot()),
    };
    this.emitter.toRoom(this.code, Events.SNAPSHOT, snap);
  }

  roomStateFor(playerId: string): RoomStateMessage {
    const me = this.players.find((p) => p.id === playerId);
    return {
      code: this.code,
      youId: playerId,
      // O token vai APENAS para o dono da sessao, nunca no broadcast.
      youToken: me?.token ?? '',
      hostId: this.hostId,
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        ready: p.wantsRematch,
        connected: p.connected,
        score: p.score,
      })),
      phase: this.phase,
      roundsToWin: GAME.ROUNDS_TO_WIN,
    };
  }

  broadcastRoomState(): void {
    for (const p of this.players) {
      if (p.socketId) this.emitter.toSocket(p.socketId, Events.ROOM_STATE, this.roomStateFor(p.id));
    }
  }
}

/** Desfaz o empurrao se ele jogou o jogador para dentro da geometria. */
function unstickFromWall(pos: Vec3, nx: number, nz: number, sign: number): void {
  const aabb = playerAABB(pos, GAME.PLAYER.RADIUS, GAME.PLAYER.HEIGHT);
  if (!WORLD.anyOverlap(aabb)) return;
  pos.x += nx * sign;
  pos.z += nz * sign;
}

/** Desvia a direcao dentro de um cone de `spread` radianos. */
function perturb(dir: Vec3, spread: number, rng: () => number): Vec3 {
  if (spread <= 0) return dir;
  // Base ortonormal em torno da direcao de mira.
  const up: Vec3 = Math.abs(dir.y) > 0.99 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
  const rx = dir.y * up.z - dir.z * up.y;
  const ry = dir.z * up.x - dir.x * up.z;
  const rz = dir.x * up.y - dir.y * up.x;
  const rl = Math.hypot(rx, ry, rz) || 1;
  const ux = ry / rl * dir.z - rz / rl * dir.y;
  const uy = rz / rl * dir.x - rx / rl * dir.z;
  const uz = rx / rl * dir.y - ry / rl * dir.x;

  const angle = rng() * Math.PI * 2;
  // sqrt para distribuir uniformemente no disco (sem concentrar no centro).
  const radius = spread * Math.sqrt(rng());
  const ox = (rx / rl) * Math.cos(angle) * radius + ux * Math.sin(angle) * radius;
  const oy = (ry / rl) * Math.cos(angle) * radius + uy * Math.sin(angle) * radius;
  const oz = (rz / rl) * Math.cos(angle) * radius + uz * Math.sin(angle) * radius;

  const nx = dir.x + ox;
  const ny = dir.y + oy;
  const nz = dir.z + oz;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / len, y: ny / len, z: nz / len };
}
