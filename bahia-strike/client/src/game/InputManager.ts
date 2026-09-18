import { Button, GAME, type InputCommand } from '@bahia/shared';
import type { Settings } from './Settings.js';

/**
 * Teclado, mouse e pointer lock.
 *
 * Regra critica de QA: quando o jogo NAO tem o foco (menu aberto, aba em
 * segundo plano, ESC pressionado), nenhuma tecla pode continuar valendo. Sem
 * isso o personagem anda sozinho com a janela minimizada e o adversario ve um
 * fantasma correndo.
 */
export class InputManager {
  private keys = new Set<string>();
  private mouseDown = false;
  private canvas: HTMLCanvasElement;
  private settings: Settings;

  yaw = 0;
  pitch = 0;
  /** Slot desejado; so muda por 1/2/3 ou roda do mouse. */
  weapon = 1;
  locked = false;

  onLockChange: ((locked: boolean) => void) | null = null;
  onToggleDebug: (() => void) | null = null;

  /** Acumuladores de recoil aplicados a camera pelo jogo. */
  private recoilPitch = 0;
  private recoilYaw = 0;

  constructor(canvas: HTMLCanvasElement, settings: Settings) {
    this.canvas = canvas;
    this.settings = settings;

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    // Perder o foco tem que zerar tudo, senao a tecla fica "presa".
    window.addEventListener('blur', this.releaseAll);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.releaseAll();
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  requestLock(): void {
    if (!this.locked) void this.canvas.requestPointerLock();
  }

  exitLock(): void {
    if (this.locked) document.exitPointerLock();
  }

  releaseAll = (): void => {
    this.keys.clear();
    this.mouseDown = false;
  };

  private onPointerLockChange = (): void => {
    this.locked = document.pointerLockElement === this.canvas;
    if (!this.locked) this.releaseAll();
    this.onLockChange?.(this.locked);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'F3') {
      e.preventDefault();
      this.onToggleDebug?.();
      return;
    }
    // Digitando num input do menu: o jogo nao pode capturar a tecla.
    if (isTypingTarget(e.target)) return;
    if (!this.locked) return;
    if (e.code === 'Digit1') this.weapon = 0;
    if (e.code === 'Digit2') this.weapon = 1;
    if (e.code === 'Digit3') this.weapon = 2;
    if (e.code === 'Space') e.preventDefault();
    this.keys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (!this.locked) return;
    if (e.button === 0) this.mouseDown = true;
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) this.mouseDown = false;
  };

  private onWheel = (e: WheelEvent): void => {
    if (!this.locked) return;
    const dir = e.deltaY > 0 ? 1 : -1;
    this.weapon = (this.weapon + dir + 3) % 3;
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (!this.locked) return;
    const s = GAME.CAMERA.DEFAULT_SENSITIVITY * this.settings.sensitivity;
    this.yaw -= e.movementX * s;
    this.pitch -= e.movementY * s;
    this.clampAngles();
  };

  /** Recoil vem do jogo, mas passa pela mesma trava de pitch da camera. */
  addRecoil(pitch: number, yaw: number): void {
    this.recoilPitch += pitch;
    this.recoilYaw += yaw;
    this.pitch += pitch;
    this.yaw += yaw;
    this.clampAngles();
  }

  /** Recupera parte do recoil, como uma arma real voltando ao lugar. */
  recoverRecoil(dt: number): void {
    const recover = Math.min(1, dt * 6);
    const dp = this.recoilPitch * recover;
    const dy = this.recoilYaw * recover;
    this.pitch -= dp;
    this.yaw -= dy;
    this.recoilPitch -= dp;
    this.recoilYaw -= dy;
    this.clampAngles();
  }

  private clampAngles(): void {
    const limit = GAME.CAMERA.PITCH_LIMIT;
    if (this.pitch > limit) this.pitch = limit;
    if (this.pitch < -limit) this.pitch = -limit;
    // Mantem yaw em [-PI, PI] para bater com a normalizacao do servidor.
    if (this.yaw > Math.PI) this.yaw -= Math.PI * 2;
    if (this.yaw < -Math.PI) this.yaw += Math.PI * 2;
  }

  setAngles(yaw: number, pitch: number): void {
    this.yaw = yaw;
    this.pitch = pitch;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.clampAngles();
  }

  get firing(): boolean {
    return this.locked && this.mouseDown;
  }

  buildCommand(seq: number, dtMs: number): InputCommand {
    let buttons = 0;
    if (this.locked) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) buttons |= Button.FORWARD;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) buttons |= Button.BACK;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) buttons |= Button.LEFT;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) buttons |= Button.RIGHT;
      if (this.keys.has('Space')) buttons |= Button.JUMP;
      if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) buttons |= Button.SPRINT;
      if (this.keys.has('KeyR')) buttons |= Button.RELOAD;
      if (this.mouseDown) buttons |= Button.FIRE;
    }
    return {
      seq,
      dtMs,
      buttons,
      yaw: this.yaw,
      pitch: this.pitch,
      weapon: this.weapon,
    };
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('wheel', this.onWheel);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    window.removeEventListener('blur', this.releaseAll);
  }
}

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}
