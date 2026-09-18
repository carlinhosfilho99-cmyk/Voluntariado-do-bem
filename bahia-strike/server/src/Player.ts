import {
  GAME,
  DEFAULT_SLOT,
  WEAPON_BY_SLOT,
  getWeapon,
  type InputCommand,
  type MovementState,
  type PlayerSnapshot,
  type SpawnPoint,
  type Vec3,
} from '@bahia/shared';

interface HistorySample {
  t: number;
  pos: Vec3;
}

/**
 * Jogador do lado do servidor. Esta classe e a UNICA fonte de verdade sobre
 * posicao, vida, colete e municao. Nada do que o cliente afirma sobre esses
 * valores e aceito - o cliente so envia intencao (InputCommand).
 */
export class ServerPlayer {
  readonly id: string;
  readonly token: string;
  name: string;

  socketId: string | null = null;
  connected = false;
  disconnectedAt = 0;
  /** Indice do slot na sala (0 ou 1). Define o spawn base. */
  slotIndex = 0;

  score = 0;
  wantsRematch = false;

  movement: MovementState = {
    pos: { x: 0, y: 0, z: 0 },
    vel: { x: 0, y: 0, z: 0 },
    onGround: false,
  };
  yaw = 0;
  pitch = 0;

  hp: number = GAME.MAX_HP;
  armor: number = GAME.MAX_ARMOR;
  alive = true;

  weapon: number = DEFAULT_SLOT;
  ammo: number[] = [];
  reserve: number[] = [];
  reloadEndsAt = 0;
  nextFireAt = 0;
  /** Dispersao acumulada por disparos em sequencia. */
  spread = 0;
  private lastShotAt = 0;
  /** Detecta borda de subida do gatilho (armas semiautomaticas). */
  fireHeld = false;
  shotCounter = 0;

  lastProcessedSeq = -1;
  pending: InputCommand[] = [];

  /** Orcamento de tempo simulado - anti speed-hack por inflacao de comandos. */
  private budgetWindowStart = 0;
  private budgetConsumedMs = 0;
  /** Contador de pacotes para throttle. */
  private packetWindowStart = 0;
  private packetCount = 0;

  /** RTT medido PELO SERVIDOR (o cliente nao pode inflar para ganhar rewind). */
  rtt = 0;
  lastProbeId = 0;
  lastProbeSentAt = 0;

  private history: HistorySample[] = [];
  /** Motivo do abate mais recente, consumido pela sala no fim do tick. */
  pendingDeath: { killerId: string | null; region: string | null; weapon: number | null } | null =
    null;

  constructor(id: string, token: string, name: string) {
    this.id = id;
    this.token = token;
    this.name = name;
    this.resetWeapons();
  }

  resetWeapons(): void {
    this.ammo = WEAPON_BY_SLOT.map((w) => w.magazine);
    this.reserve = WEAPON_BY_SLOT.map((w) => w.reserveAmmo);
    this.weapon = DEFAULT_SLOT;
    this.reloadEndsAt = 0;
    this.nextFireAt = 0;
    this.spread = 0;
    this.shotCounter = 0;
    this.fireHeld = false;
  }

  /** Estado limpo de inicio de round. Chamado para os DOIS jogadores sempre. */
  respawn(spawn: SpawnPoint, now: number): void {
    this.hp = GAME.MAX_HP;
    this.armor = GAME.MAX_ARMOR;
    this.alive = true;
    this.pendingDeath = null;
    this.movement.pos = { x: spawn.pos.x, y: spawn.pos.y, z: spawn.pos.z };
    this.movement.vel = { x: 0, y: 0, z: 0 };
    this.movement.onGround = true;
    this.yaw = spawn.yaw;
    this.pitch = 0;
    this.resetWeapons();
    this.pending.length = 0;
    this.resetHistory(now);
  }

  /** Aceita um pacote de input; retorna false se estiver floodando. */
  acceptPacket(now: number): boolean {
    if (now - this.packetWindowStart >= 1000) {
      this.packetWindowStart = now;
      this.packetCount = 0;
    }
    this.packetCount++;
    return this.packetCount <= GAME.NET.MAX_INPUT_PACKETS_PER_SEC;
  }

  /**
   * Consome orcamento de tempo. Um cliente honesto gasta ~1000ms de simulacao
   * por 1000ms reais; permitimos 1.15x para absorver jitter. Acima disso, o
   * comando e descartado (mas ainda conta como processado, para a reconciliacao
   * do cliente nao ficar travada esperando um seq que nunca sera confirmado).
   */
  consumeBudget(now: number, dtMs: number): boolean {
    if (now - this.budgetWindowStart >= GAME.NET.TIME_BUDGET_WINDOW_MS) {
      this.budgetWindowStart = now;
      this.budgetConsumedMs = 0;
    }
    const allowance = GAME.NET.TIME_BUDGET_WINDOW_MS * GAME.NET.TIME_BUDGET_FACTOR;
    if (this.budgetConsumedMs + dtMs > allowance) return false;
    this.budgetConsumedMs += dtMs;
    return true;
  }

  /**
   * Zera o historico de posicoes. OBRIGATORIO em qualquer teleporte (respawn,
   * inicio de round): sem isso a compensacao de lag rebobinaria o jogador para
   * onde ele estava ANTES do teleporte, e ele levaria tiro num lugar onde nao
   * esta mais.
   */
  resetHistory(now: number): void {
    this.history.length = 0;
    this.recordHistory(now);
  }

  recordHistory(now: number): void {
    this.history.push({ t: now, pos: { ...this.movement.pos } });
    const cutoff = now - GAME.NET.HISTORY_MS;
    while (this.history.length > 2 && this.history[0].t < cutoff) this.history.shift();
  }

  /** Posicao interpolada no passado - base da compensacao de lag. */
  positionAt(t: number): Vec3 {
    if (this.history.length === 0) return { ...this.movement.pos };
    if (t >= this.history[this.history.length - 1].t) {
      return { ...this.history[this.history.length - 1].pos };
    }
    if (t <= this.history[0].t) return { ...this.history[0].pos };
    for (let i = this.history.length - 1; i > 0; i--) {
      const b = this.history[i];
      const a = this.history[i - 1];
      if (t >= a.t && t <= b.t) {
        const span = b.t - a.t;
        const f = span > 0 ? (t - a.t) / span : 0;
        return {
          x: a.pos.x + (b.pos.x - a.pos.x) * f,
          y: a.pos.y + (b.pos.y - a.pos.y) * f,
          z: a.pos.z + (b.pos.z - a.pos.z) * f,
        };
      }
    }
    return { ...this.movement.pos };
  }

  /** Dispersao atual, decaindo com o tempo desde o ultimo disparo. */
  currentSpread(now: number): number {
    const w = getWeapon(this.weapon);
    const elapsed = now - this.lastShotAt;
    const decayed = Math.max(0, this.spread - elapsed * 0.00012);
    return Math.min(w.maxSpread, w.spread + decayed);
  }

  registerShot(now: number): void {
    const w = getWeapon(this.weapon);
    const elapsed = now - this.lastShotAt;
    this.spread = Math.max(0, this.spread - elapsed * 0.00012) + w.spreadPerShot;
    if (this.spread > w.maxSpread) this.spread = w.maxSpread;
    this.lastShotAt = now;
    this.shotCounter++;
  }

  toSnapshot(): PlayerSnapshot {
    return {
      id: this.id,
      name: this.name,
      pos: { ...this.movement.pos },
      vel: { ...this.movement.vel },
      onGround: this.movement.onGround,
      yaw: this.yaw,
      pitch: this.pitch,
      hp: Math.round(this.hp),
      armor: Math.round(this.armor),
      alive: this.alive,
      weapon: this.weapon,
      ammo: this.ammo[this.weapon] ?? 0,
      reserve: this.reserve[this.weapon] ?? 0,
      reloadEndsAt: this.reloadEndsAt,
      lastProcessedSeq: this.lastProcessedSeq,
      score: this.score,
      connected: this.connected,
      speed: Math.hypot(this.movement.vel.x, this.movement.vel.z),
    };
  }
}
