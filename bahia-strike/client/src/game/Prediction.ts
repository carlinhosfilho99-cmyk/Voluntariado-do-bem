import {
  CollisionWorld,
  GAME,
  applyInput,
  distance,
  type InputCommand,
  type MovementState,
  type PlayerSnapshot,
  type Vec3,
} from '@bahia/shared';

interface PendingCommand {
  cmd: InputCommand;
  frozen: boolean;
}

/**
 * Predicao local + reconciliacao com o servidor.
 *
 * O cliente aplica o proprio input na hora (sem isso, andar teria o atraso do
 * ping inteiro). Quando o snapshot chega, voltamos para o estado autoritativo e
 * reaplicamos os comandos ainda nao confirmados. Se cliente e servidor rodam a
 * MESMA funcao de movimento, o resultado bate e nada se mexe na tela.
 */
export class Prediction {
  state: MovementState = {
    pos: { x: 0, y: 0, z: 0 },
    vel: { x: 0, y: 0, z: 0 },
    onGround: false,
  };
  private pending: PendingCommand[] = [];
  private world: CollisionWorld;

  /**
   * Erro residual desenhado com suavizacao. Corrigir a camera "no soco" a cada
   * 50ms gera tremor; empurrar o erro para um offset que decai deixa a
   * correcao invisivel sem mentir sobre a posicao autoritativa.
   */
  private smoothing: Vec3 = { x: 0, y: 0, z: 0 };
  lastCorrection = 0;
  hardSnaps = 0;

  constructor(world: CollisionWorld) {
    this.world = world;
  }

  reset(pos: Vec3): void {
    this.state.pos = { ...pos };
    this.state.vel = { x: 0, y: 0, z: 0 };
    this.state.onGround = true;
    this.pending.length = 0;
    this.smoothing = { x: 0, y: 0, z: 0 };
  }

  apply(cmd: InputCommand, frozen: boolean): void {
    applyInput(this.state, cmd, this.world, frozen);
    this.pending.push({ cmd, frozen });
    // Teto de seguranca: com o servidor mudo, o buffer nao pode crescer sem fim.
    if (this.pending.length > 240) this.pending.shift();
  }

  reconcile(snap: PlayerSnapshot, frozenNow: boolean): void {
    this.pending = this.pending.filter((p) => p.cmd.seq > snap.lastProcessedSeq);

    const before: Vec3 = { ...this.state.pos };

    this.state.pos = { ...snap.pos };
    this.state.vel = { ...snap.vel };
    this.state.onGround = snap.onGround;

    for (const p of this.pending) {
      applyInput(this.state, p.cmd, this.world, p.frozen);
    }

    const error = distance(before, this.state.pos);
    this.lastCorrection = error;

    if (error > 2.5) {
      // Teleporte legitimo (respawn, inicio de round) ou dessincronizacao seria:
      // nao adianta suavizar, tem que assumir o estado do servidor na hora.
      this.smoothing = { x: 0, y: 0, z: 0 };
      this.hardSnaps++;
      return;
    }
    // Erro pequeno: absorve visualmente.
    this.smoothing = {
      x: before.x - this.state.pos.x + this.smoothing.x,
      y: before.y - this.state.pos.y + this.smoothing.y,
      z: before.z - this.state.pos.z + this.smoothing.z,
    };
    const max = 0.6;
    const len = Math.hypot(this.smoothing.x, this.smoothing.y, this.smoothing.z);
    if (len > max) {
      const s = max / len;
      this.smoothing.x *= s;
      this.smoothing.y *= s;
      this.smoothing.z *= s;
    }
    if (frozenNow) this.smoothing = { x: 0, y: 0, z: 0 };
  }

  /** Posicao para desenhar a camera (autoritativa + resto do erro decaindo). */
  renderPosition(dt: number): Vec3 {
    const decay = Math.exp(-dt * 12);
    this.smoothing.x *= decay;
    this.smoothing.y *= decay;
    this.smoothing.z *= decay;
    return {
      x: this.state.pos.x + this.smoothing.x,
      y: this.state.pos.y + this.smoothing.y,
      z: this.state.pos.z + this.smoothing.z,
    };
  }

  get eyeHeight(): number {
    return GAME.PLAYER.EYE_HEIGHT;
  }

  get pendingCount(): number {
    return this.pending.length;
  }
}
