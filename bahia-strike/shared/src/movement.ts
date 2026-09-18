import { GAME } from './constants.js';
import { Button, type InputCommand, type Vec3 } from './types.js';
import { clamp } from './math.js';
import { CollisionWorld, moveWithCollision } from './collision.js';

export interface MovementState {
  pos: Vec3;
  vel: Vec3;
  onGround: boolean;
}

export interface MovementFlags {
  jumped: boolean;
  landed: boolean;
  /** Caiu abaixo do limite do mundo - o servidor trata como morte. */
  fellOutOfWorld: boolean;
  hitWall: boolean;
}

/**
 * Passo de movimento AUTORITATIVO. O cliente chama para prever, o servidor
 * chama para decidir. Mesma funcao, mesma matematica, mesmos limites: e o que
 * mantem predicao e autoridade convergindo.
 *
 * `frozen` = jogador existe mas nao pode agir (countdown, morto, fim de round).
 * Mesmo congelado a gravidade continua, para ninguem ficar flutuando.
 */
export function applyInput(
  state: MovementState,
  cmd: InputCommand,
  world: CollisionWorld,
  frozen = false,
): MovementFlags {
  const P = GAME.PLAYER;
  const dt =
    clamp(cmd.dtMs, GAME.NET.MIN_COMMAND_DT_MS, GAME.NET.MAX_COMMAND_DT_MS) / 1000;

  const buttons = frozen ? 0 : cmd.buttons;
  const wasOnGround = state.onGround;

  // --- direcao desejada, relativa a orientacao da camera ---
  const sinY = Math.sin(cmd.yaw);
  const cosY = Math.cos(cmd.yaw);
  // frente = (-sin yaw, -cos yaw); direita = (cos yaw, -sin yaw)
  let wx = 0;
  let wz = 0;
  if (buttons & Button.FORWARD) {
    wx += -sinY;
    wz += -cosY;
  }
  if (buttons & Button.BACK) {
    wx += sinY;
    wz += cosY;
  }
  if (buttons & Button.RIGHT) {
    wx += cosY;
    wz += -sinY;
  }
  if (buttons & Button.LEFT) {
    wx += -cosY;
    wz += sinY;
  }

  // Normalizar: sem isso, W+D andaria 1.41x mais rapido que W.
  const wishLen = Math.hypot(wx, wz);
  if (wishLen > 1e-6) {
    wx /= wishLen;
    wz /= wishLen;
  }

  // Sprint so vale indo para frente - correr de re nao faz sentido e vira exploit de peek.
  const sprinting =
    (buttons & Button.SPRINT) !== 0 &&
    (buttons & Button.FORWARD) !== 0 &&
    (buttons & Button.BACK) === 0;
  const targetSpeed = wishLen > 1e-6 ? (sprinting ? P.SPRINT_SPEED : P.WALK_SPEED) : 0;

  const desiredX = wx * targetSpeed;
  const desiredZ = wz * targetSpeed;

  // No ar sem input, o momento e preservado (nada de frear voando).
  if (state.onGround || wishLen > 1e-6) {
    const rate = (state.onGround ? P.ACCEL : P.AIR_ACCEL) * dt;
    let dvx = desiredX - state.vel.x;
    let dvz = desiredZ - state.vel.z;
    const dvLen = Math.hypot(dvx, dvz);
    if (dvLen > rate && dvLen > 1e-9) {
      dvx = (dvx / dvLen) * rate;
      dvz = (dvz / dvLen) * rate;
    }
    state.vel.x += dvx;
    state.vel.z += dvz;
  }

  // --- pulo ---
  let jumped = false;
  if (buttons & Button.JUMP && state.onGround) {
    state.vel.y = P.JUMP_SPEED;
    state.onGround = false;
    jumped = true;
  }

  // --- gravidade ---
  state.vel.y += P.GRAVITY * dt;
  if (state.vel.y < -60) state.vel.y = -60;

  // Trava dura de velocidade horizontal (rede a serie corrompida / bug de fisica).
  const hSpeed = Math.hypot(state.vel.x, state.vel.z);
  if (hSpeed > P.MAX_SPEED_HARD) {
    const s = P.MAX_SPEED_HARD / hSpeed;
    state.vel.x *= s;
    state.vel.z *= s;
  }

  const res = moveWithCollision(
    world,
    state.pos,
    state.vel,
    dt,
    P.RADIUS,
    P.HEIGHT,
    P.STEP_HEIGHT,
  );
  state.onGround = res.onGround;

  return {
    jumped,
    landed: !wasOnGround && res.onGround,
    fellOutOfWorld: state.pos.y < P.KILL_Y,
    hitWall: res.hitWall,
  };
}

/** Velocidade horizontal atual (HUD, som de passo, animacao remota). */
export function horizontalSpeed(state: MovementState): number {
  return Math.hypot(state.vel.x, state.vel.z);
}
