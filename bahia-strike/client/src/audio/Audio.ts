import type { Vec3 } from '@bahia/shared';

/**
 * Audio 100% sintetizado em WebAudio.
 *
 * Decisao deliberada: nenhum arquivo de som de terceiros entra no projeto.
 * Isso resolve licenciamento de uma vez, zera o peso de download e ainda deixa
 * cada arma com timbre proprio. Sons posicionados usam PannerNode, entao o tiro
 * do adversario realmente vem da direcao dele.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private volume = 0.6;
  private lastStep = 0;

  /** Precisa de um gesto do usuario: navegadores bloqueiam audio automatico. */
  resume(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as any).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      this.noise = this.makeNoise(this.ctx);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.master) this.master.gain.value = this.volume;
  }

  private makeNoise(ctx: AudioContext): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * 0.6);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  /**
   * Atualiza o "ouvido" para o audio posicional fazer sentido.
   *
   * Recebe posicao e direcao ja calculadas de proposito: assim este modulo nao
   * depende do Three.js e nao ha risco de passar o tipo errado para a camera.
   */
  updateListener(pos: Vec3, forward: Vec3): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const l = ctx.listener;
    const p = pos;
    const f = forward;
    if (l.positionX) {
      l.positionX.value = p.x;
      l.positionY.value = p.y;
      l.positionZ.value = p.z;
      l.forwardX.value = f.x;
      l.forwardY.value = f.y;
      l.forwardZ.value = f.z;
      l.upX.value = 0;
      l.upY.value = 1;
      l.upZ.value = 0;
    } else {
      (l as any).setPosition?.(p.x, p.y, p.z);
      (l as any).setOrientation?.(f.x, f.y, f.z, 0, 1, 0);
    }
  }

  private destination(at?: Vec3): AudioNode | null {
    if (!this.ctx || !this.master) return null;
    if (!at) return this.master;
    const panner = this.ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 4;
    panner.maxDistance = 90;
    panner.rolloffFactor = 1.1;
    panner.positionX.value = at.x;
    panner.positionY.value = at.y;
    panner.positionZ.value = at.z;
    panner.connect(this.master);
    return panner;
  }

  private burst(opts: {
    at?: Vec3;
    gain: number;
    decay: number;
    from: number;
    to: number;
    type?: BiquadFilterType;
    q?: number;
  }): void {
    const ctx = this.ctx;
    const dest = this.destination(opts.at);
    if (!ctx || !this.noise || !dest) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = opts.type ?? 'lowpass';
    filter.Q.value = opts.q ?? 1;
    filter.frequency.setValueAtTime(opts.from, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, opts.to), now + opts.decay);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(opts.gain, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + opts.decay);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(now);
    src.stop(now + opts.decay + 0.05);
  }

  private tone(opts: {
    at?: Vec3;
    freq: number;
    endFreq?: number;
    gain: number;
    decay: number;
    type?: OscillatorType;
    delay?: number;
  }): void {
    const ctx = this.ctx;
    const dest = this.destination(opts.at);
    if (!ctx || !dest) return;
    const now = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(opts.freq, now);
    if (opts.endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), now + opts.decay);
    }
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(opts.gain, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + opts.decay);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + opts.decay + 0.05);
  }

  shot(slot: number, at?: Vec3): void {
    // Cada arma tem timbre proprio: grave e longo na escopeta, seco no rifle.
    if (slot === 0) {
      this.burst({ at, gain: 0.5, decay: 0.16, from: 5200, to: 700 });
      this.tone({ at, freq: 170, endFreq: 62, gain: 0.32, decay: 0.12 });
    } else if (slot === 1) {
      this.burst({ at, gain: 0.55, decay: 0.2, from: 7200, to: 900 });
      this.tone({ at, freq: 210, endFreq: 70, gain: 0.3, decay: 0.14 });
    } else {
      this.burst({ at, gain: 0.72, decay: 0.42, from: 3400, to: 260 });
      this.tone({ at, freq: 120, endFreq: 42, gain: 0.42, decay: 0.3 });
    }
  }

  dryFire(): void {
    this.burst({ gain: 0.22, decay: 0.05, from: 2600, to: 1200, type: 'bandpass', q: 6 });
  }

  reloadStart(): void {
    this.burst({ gain: 0.3, decay: 0.07, from: 2200, to: 900, type: 'bandpass', q: 5 });
    this.tone({ freq: 320, endFreq: 180, gain: 0.14, decay: 0.08, type: 'square', delay: 0.12 });
  }

  reloadEnd(): void {
    this.burst({ gain: 0.34, decay: 0.08, from: 3200, to: 1100, type: 'bandpass', q: 7 });
  }

  step(now: number, running: boolean, at?: Vec3): void {
    const interval = running ? 290 : 420;
    if (now - this.lastStep < interval) return;
    this.lastStep = now;
    this.burst({
      at,
      gain: running ? 0.2 : 0.13,
      decay: 0.09,
      from: 1500,
      to: 320,
      type: 'bandpass',
      q: 1.4,
    });
  }

  hitConfirm(): void {
    this.tone({ freq: 1250, endFreq: 900, gain: 0.2, decay: 0.07, type: 'triangle' });
  }

  tookDamage(): void {
    this.burst({ gain: 0.42, decay: 0.2, from: 900, to: 140 });
    this.tone({ freq: 95, endFreq: 55, gain: 0.3, decay: 0.24 });
  }

  impact(at: Vec3): void {
    this.burst({ at, gain: 0.26, decay: 0.1, from: 4200, to: 700, type: 'bandpass', q: 2 });
  }

  death(at?: Vec3): void {
    this.tone({ at, freq: 420, endFreq: 70, gain: 0.34, decay: 0.7, type: 'sawtooth' });
  }

  countdownBeep(final: boolean): void {
    this.tone({
      freq: final ? 900 : 520,
      gain: 0.28,
      decay: final ? 0.4 : 0.14,
      type: 'triangle',
    });
  }

  roundWon(): void {
    [523, 659, 784].forEach((f, i) =>
      this.tone({ freq: f, gain: 0.24, decay: 0.32, type: 'triangle', delay: i * 0.1 }),
    );
  }

  roundLost(): void {
    [392, 330, 262].forEach((f, i) =>
      this.tone({ freq: f, gain: 0.22, decay: 0.34, type: 'triangle', delay: i * 0.12 }),
    );
  }

  matchWon(): void {
    [523, 659, 784, 1046].forEach((f, i) =>
      this.tone({ freq: f, gain: 0.3, decay: 0.6, type: 'triangle', delay: i * 0.13 }),
    );
  }

  matchLost(): void {
    [440, 349, 262, 196].forEach((f, i) =>
      this.tone({ freq: f, gain: 0.28, decay: 0.7, type: 'sawtooth', delay: i * 0.16 }),
    );
  }

  dispose(): void {
    void this.ctx?.close();
    this.ctx = null;
    this.master = null;
  }
}
