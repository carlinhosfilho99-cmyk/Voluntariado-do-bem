/**
 * BAHIA STRIKE - Contratos de dados compartilhados entre cliente e servidor.
 *
 * Regra de ouro: TODA estrutura que trafega pela rede e todo estado que precisa
 * existir nos dois lados e definido aqui. Cliente e servidor importam deste
 * arquivo para que uma mudanca de formato quebre o build dos dois lados ao mesmo
 * tempo (em vez de virar dessincronizacao silenciosa em producao).
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Fase da partida. E o servidor quem dita a fase; o cliente apenas reflete. */
export enum MatchPhase {
  WAITING_FOR_PLAYERS = 'WAITING_FOR_PLAYERS',
  COUNTDOWN = 'COUNTDOWN',
  PLAYING = 'PLAYING',
  ROUND_END = 'ROUND_END',
  MATCH_END = 'MATCH_END',
}

/** Estado de tela do cliente (nao trafega; existe so no front). */
export enum ClientScreen {
  MENU = 'MENU',
  CONNECTING = 'CONNECTING',
  LOBBY = 'LOBBY',
  IN_GAME = 'IN_GAME',
  DISCONNECTED = 'DISCONNECTED',
}

/** Bitmask de botoes de um comando de input. */
export const Button = {
  FORWARD: 1 << 0,
  BACK: 1 << 1,
  LEFT: 1 << 2,
  RIGHT: 1 << 3,
  JUMP: 1 << 4,
  SPRINT: 1 << 5,
  FIRE: 1 << 6,
  RELOAD: 1 << 7,
} as const;

export type ButtonMask = number;

/**
 * Um comando de input. O cliente gera em ~60Hz, aplica localmente (predicao) e
 * envia ao servidor. O servidor reprocessa o MESMO comando com a MESMA funcao
 * de movimento, garantindo que predicao e autoridade convirjam.
 *
 * `seq` e monotonico por jogador e serve para reconciliacao.
 * `dtMs` e validado/clampado pelo servidor (anti speed-hack).
 */
export interface InputCommand {
  seq: number;
  dtMs: number;
  buttons: ButtonMask;
  yaw: number;
  pitch: number;
  /** Slot de arma desejado (0..2). Troca e resolvida no tick do comando. */
  weapon: number;
}

/** Regiao de acerto - define multiplicador de dano. */
export enum HitRegion {
  HEAD = 'HEAD',
  TORSO = 'TORSO',
  LEGS = 'LEGS',
}

export interface WeaponDef {
  id: string;
  name: string;
  slot: number;
  /** Dano base no torso a queima-roupa. */
  damage: number;
  /** Intervalo minimo entre disparos, em ms. */
  fireIntervalMs: number;
  magazine: number;
  reserveAmmo: number;
  reloadMs: number;
  /** Numero de projeteis por disparo (shotgun > 1). */
  pellets: number;
  /** Dispersao base em radianos (0 = perfeitamente preciso). */
  spread: number;
  /** Dispersao adicional acumulada por disparo consecutivo. */
  spreadPerShot: number;
  /** Dispersao maxima. */
  maxSpread: number;
  /** Recoil vertical aplicado a camera por disparo (radianos). */
  recoil: number;
  /** Alcance maximo do raycast, em metros. */
  range: number;
  /** A partir desta distancia o dano decai linearmente ate damageMinFactor. */
  falloffStart: number;
  falloffEnd: number;
  damageMinFactor: number;
  automatic: boolean;
}

/** Estado das armas de um jogador (autoridade do servidor). */
export interface WeaponRuntime {
  slot: number;
  ammo: number;
  reserve: number;
}

/** Snapshot de um jogador, como enviado pelo servidor. */
export interface PlayerSnapshot {
  id: string;
  name: string;
  pos: Vec3;
  /** Velocidade autoritativa. Sem ela a reconciliacao do cliente zera o impulso. */
  vel: Vec3;
  onGround: boolean;
  yaw: number;
  pitch: number;
  hp: number;
  armor: number;
  alive: boolean;
  /** Slot de arma equipada. */
  weapon: number;
  ammo: number;
  reserve: number;
  /** Timestamp do servidor em que o reload termina (0 = nao recarregando). */
  reloadEndsAt: number;
  /** Ultimo input processado pelo servidor (reconciliacao). */
  lastProcessedSeq: number;
  score: number;
  /** true enquanto o socket estiver ausente mas o slot reservado. */
  connected: boolean;
  /** Velocidade horizontal, usada para animacao/som de passos no outro cliente. */
  speed: number;
}

/** Snapshot completo do mundo. Enviado a SNAPSHOT_RATE Hz. */
export interface WorldSnapshot {
  /** Timestamp autoritativo do servidor (ms). */
  t: number;
  phase: MatchPhase;
  /** Quando a fase atual termina (ms, relogio do servidor). 0 = sem prazo. */
  phaseEndsAt: number;
  round: number;
  players: PlayerSnapshot[];
}

export interface RoomPlayerInfo {
  id: string;
  name: string;
  ready: boolean;
  connected: boolean;
  score: number;
}

export interface RoomStateMessage {
  code: string;
  youId: string;
  /** Token de sessao do proprio jogador - usado para reconectar apos F5. */
  youToken: string;
  hostId: string;
  players: RoomPlayerInfo[];
  phase: MatchPhase;
  roundsToWin: number;
}

/** Erros de sala com codigo estavel, para o cliente traduzir sem parsear texto. */
export enum RoomErrorCode {
  NOT_FOUND = 'NOT_FOUND',
  FULL = 'FULL',
  INVALID_CODE = 'INVALID_CODE',
  INVALID_NAME = 'INVALID_NAME',
  ALREADY_IN_ROOM = 'ALREADY_IN_ROOM',
  RATE_LIMITED = 'RATE_LIMITED',
  MATCH_IN_PROGRESS = 'MATCH_IN_PROGRESS',
  INTERNAL = 'INTERNAL',
}

export interface RoomErrorMessage {
  code: RoomErrorCode;
  message: string;
}

/** Onde um projetil terminou. O tipo decide o efeito: faisca, sangue ou nada. */
export interface ShotImpact {
  p: Vec3;
  kind: 'WALL' | 'PLAYER' | 'AIR';
}

/** Evento visual/sonoro de disparo. Nao carrega dano (o dano vem em DamageEvent). */
export interface ShotEvent {
  shooterId: string;
  weapon: number;
  origin: Vec3;
  /** Um impacto por projetil (a escopeta tem varios). */
  impacts: ShotImpact[];
  /** true se ao menos um projetil acertou um jogador. */
  hitPlayer: boolean;
}

export interface DamageEvent {
  targetId: string;
  attackerId: string;
  amount: number;
  /**
   * HP/colete restantes do alvo. Enviados com -1 para quem NAO e o alvo:
   * o atacante recebe a confirmacao do acerto, mas nao ganha um medidor de
   * vida do adversario que o jogo nao pretende dar.
   */
  hp: number;
  armor: number;
  region: HitRegion;
  weapon: number;
}

export interface DeathEvent {
  victimId: string;
  killerId: string | null;
  region: HitRegion | null;
  weapon: number | null;
  /** Morte simultanea: os dois morreram no mesmo tick. */
  trade: boolean;
}

export interface RoundEndEvent {
  round: number;
  /** null = empate (ambos morreram no mesmo tick ou tempo esgotou). */
  winnerId: string | null;
  scores: Record<string, number>;
  reason: 'KILL' | 'TRADE' | 'TIMEOUT' | 'DISCONNECT';
}

export interface MatchResult {
  winnerId: string | null;
  scores: Record<string, number>;
  reason: 'ROUNDS' | 'FORFEIT';
}

/** Nomes dos eventos de socket. Centralizados para evitar typo silencioso. */
export const Events = {
  // cliente -> servidor
  ROOM_CREATE: 'room:create',
  ROOM_JOIN: 'room:join',
  ROOM_LEAVE: 'room:leave',
  PLAYER_READY: 'player:ready',
  INPUT: 'input',
  REMATCH: 'match:rematch',
  PING: 'net:ping',

  // servidor -> cliente
  ROOM_STATE: 'room:state',
  ROOM_ERROR: 'room:error',
  SNAPSHOT: 'snapshot',
  SHOT: 'event:shot',
  DAMAGE: 'event:damage',
  DEATH: 'event:death',
  ROUND_END: 'event:round_end',
  MATCH_END: 'event:match_end',
  PONG: 'net:pong',
} as const;
