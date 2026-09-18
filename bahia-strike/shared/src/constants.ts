/**
 * Tuning central do BAHIA STRIKE.
 *
 * CONTRADICOES RESOLVIDAS (ver docs/ANALISE.md):
 *  - Rounds para vencer: 5 (spec cita 5 em dois pontos; nenhum outro valor).
 *  - HP: 100 + 50 de colete. O colete absorve parte do dano ate zerar.
 *  - Armas no MVP: 3 definidas em dados (pistola/rifle/shotgun). O sistema de
 *    tiro e unico e data-driven, entao "uma arma" e "tres armas" custam o mesmo.
 */
export const GAME = {
  /** Hz da simulacao autoritativa do servidor. */
  TICK_RATE: 60,
  /** Hz de envio de snapshots aos clientes. */
  SNAPSHOT_RATE: 20,
  /** Hz de amostragem de input no cliente. */
  INPUT_RATE: 60,

  ROUNDS_TO_WIN: 5,
  /** Teto de rounds, protege contra partida infinita por empates seguidos. */
  MAX_ROUNDS: 15,

  COUNTDOWN_MS: 3000,
  ROUND_END_MS: 3500,
  /** Tempo maximo de um round. Evita "round preso" com jogadores escondidos. */
  ROUND_TIME_MS: 100000,
  /** Janela de reconexao antes de dar a partida por W.O. */
  DISCONNECT_GRACE_MS: 20000,

  MAX_HP: 100,
  MAX_ARMOR: 50,
  /** Fracao do dano absorvida pelo colete enquanto ele existir. */
  ARMOR_ABSORB: 0.5,

  PLAYER: {
    /** Raio do cilindro de colisao. */
    RADIUS: 0.42,
    HEIGHT: 1.8,
    EYE_HEIGHT: 1.62,
    WALK_SPEED: 5.2,
    SPRINT_SPEED: 7.6,
    /** Aceleracao no chao (m/s^2). */
    ACCEL: 62,
    /** Aceleracao no ar - baixa de proposito, sem air-strafe abusivo. */
    AIR_ACCEL: 9,
    FRICTION: 11,
    GRAVITY: -22,
    JUMP_SPEED: 7.0,
    /** Altura maxima de degrau que o jogador sobe automaticamente. */
    STEP_HEIGHT: 0.55,
    /** Velocidade horizontal maxima admitida pelo servidor (anti speed-hack). */
    MAX_SPEED_HARD: 9.0,
    /** Y abaixo do qual o jogador e considerado "fora do mapa". */
    KILL_Y: -12,
  },

  CAMERA: {
    /** Limite de pitch para a camera nao virar de cabeca para baixo. */
    PITCH_LIMIT: Math.PI / 2 - 0.02,
    DEFAULT_SENSITIVITY: 0.0022,
    FOV: 78,
  },

  NET: {
    /** Atraso de interpolacao do cliente para suavizar o jogador remoto. */
    INTERP_DELAY_MS: 110,
    /** Maximo de comandos aceitos por pacote (anti flood). */
    MAX_COMMANDS_PER_PACKET: 30,
    /** Teto de dt de um comando. Protege contra "1 comando = 5 segundos". */
    MAX_COMMAND_DT_MS: 50,
    MIN_COMMAND_DT_MS: 1,
    /**
     * Orcamento de tempo simulado: o jogador pode simular no maximo
     * 1.15x o tempo real numa janela deslizante. Mata speed-hack por
     * inflacao de comandos sem punir jitter normal de rede.
     */
    TIME_BUDGET_FACTOR: 1.15,
    TIME_BUDGET_WINDOW_MS: 1000,
    /** Teto de compensacao de lag no servidor. */
    MAX_REWIND_MS: 250,
    /** Historico de posicoes guardado para compensacao de lag. */
    HISTORY_MS: 1000,
    /** Pacotes de input por segundo aceitos antes de throttle. */
    MAX_INPUT_PACKETS_PER_SEC: 45,
  },

  ROOM: {
    MAX_PLAYERS: 2,
    CODE_PREFIX: 'BAH',
    CODE_DIGITS: 3,
    /** Sala vazia e destruida apos este tempo. */
    EMPTY_TTL_MS: 30000,
    MAX_ROOMS: 500,
    MAX_NAME_LENGTH: 16,
  },

  HIT: {
    /** Multiplicadores de dano por regiao. */
    HEAD: 2.2,
    TORSO: 1.0,
    LEGS: 0.75,
  },
} as const;

/** Altura (a partir dos pes) das faixas de hitbox. */
export const HITBOX = {
  LEGS_TOP: 0.9,
  TORSO_TOP: 1.55,
  HEAD_TOP: GAME.PLAYER.HEIGHT,
  /** Meia-largura das caixas de hitbox. */
  HALF_WIDTH: GAME.PLAYER.RADIUS,
  HEAD_HALF_WIDTH: 0.22,
} as const;
