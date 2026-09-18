import * as THREE from 'three';
import {
  Button,
  CENTRO_ANTIGO,
  CollisionWorld,
  Events,
  GAME,
  MatchPhase,
  dirFromAngles,
  getWeapon,
  type DamageEvent,
  type DeathEvent,
  type InputCommand,
  type MatchResult,
  type PlayerSnapshot,
  type RoomStateMessage,
  type RoundEndEvent,
  type ShotEvent,
  type WorldSnapshot,
} from '@bahia/shared';
import { WorldRenderer } from '../render/World.js';
import { Effects } from '../render/Effects.js';
import { ViewModel } from '../render/ViewModel.js';
import { PlayerActor } from '../render/Actors.js';
import { AudioEngine } from '../audio/Audio.js';
import { InputManager } from './InputManager.js';
import { Prediction } from './Prediction.js';
import { Interpolation } from './Interpolation.js';
import type { NetClient } from '../net/NetClient.js';
import type { Settings } from './Settings.js';
import type { HUD } from '../ui/HUD.js';
import type { UI } from '../ui/UI.js';

const COLLISION_WORLD = new CollisionWorld(CENTRO_ANTIGO.boxes);
const INPUT_STEP_MS = 1000 / GAME.INPUT_RATE;
const SEND_INTERVAL_MS = 1000 / 30;
/** Quantos comandos recentes reenviar por pacote (redundancia contra perda). */
const RESEND_WINDOW = 4;
const EQUIP_MS = 250;
/** Teto de passos de input por quadro, alinhado ao teto de 250ms de frameDt. */
const MAX_STEPS_PER_FRAME = 15;

export interface GameHooks {
  onMatchEnd(result: MatchResult): void;
  onRoomState(state: RoomStateMessage): void;
}

/**
 * Orquestrador do jogo no cliente.
 *
 * Divisao de responsabilidade que o projeto inteiro respeita:
 *  - o SERVIDOR decide vida, dano, municao, morte, round e placar;
 *  - o CLIENTE prevê apenas o proprio movimento e o feedback imediato do tiro;
 *  - qualquer divergencia e resolvida em favor do servidor, sempre.
 */
export class Game {
  private world: WorldRenderer;
  private effects: Effects;
  private viewModel: ViewModel;
  private input: InputManager;
  private predict = new Prediction(COLLISION_WORLD);
  private interp = new Interpolation();
  private actors = new Map<string, PlayerActor>();

  private running = false;
  private rafId = 0;
  private lastFrame = 0;
  private accumulator = 0;
  private seq = 0;
  private outgoing: InputCommand[] = [];
  private lastSend = 0;
  private frameTimes: number[] = [];

  myId = '';
  private myName = 'Voce';
  private theirName = 'Adversario';
  private phase: MatchPhase = MatchPhase.WAITING_FOR_PLAYERS;
  private phaseEndsAt = 0;
  private round = 1;
  private myScore = 0;
  private theirScore = 0;
  private alive = true;
  private wasAlive = true;
  private lastCountdownNumber = -1;
  private diedThisRound = false;

  // --- predicao de tiro/municao (so feedback; o servidor manda) ---
  private localWeapon = 1;
  /**
   * Seq do comando em que a troca de arma foi pedida. Enquanto o servidor nao
   * confirmar esse seq, um snapshot antigo NAO pode desfazer a escolha do
   * jogador - era assim que apertar "3" com ping alto simplesmente nao fazia
   * nada, porque o snapshot anterior a troca reinstalava a arma antiga.
   */
  private weaponRequestSeq = -1;
  private predictedAmmo = 0;
  private predictedReserve = 0;
  private localShots: number[] = [];
  private localNextFireAt = 0;
  private fireHeld = false;
  private lastDryFire = 0;
  private reloadEndsAt = 0;
  private lastSnapshotAmmo = 0;

  private tmpVec = new THREE.Vector3();
  private unsubscribes: Array<() => void> = [];

  constructor(
    canvas: HTMLCanvasElement,
    private net: NetClient,
    private settings: Settings,
    private hud: HUD,
    private ui: UI,
    private audio: AudioEngine,
    private hooks: GameHooks,
  ) {
    this.world = new WorldRenderer(canvas, settings.quality);
    this.effects = new Effects(this.world.scene);
    this.viewModel = new ViewModel();
    this.input = new InputManager(canvas, settings);

    this.input.onLockChange = (locked) => {
      this.ui.setPauseHint(!locked && this.running && !this.ui.modalOpen);
      if (locked) this.audio.resume();
    };
    this.input.onToggleDebug = () => {
      this.settings.debug = !this.settings.debug;
      if (!this.settings.debug) this.ui.setDebug(null);
      for (const actor of this.actors.values()) actor.setDebug(this.settings.debug);
    };

    window.addEventListener('resize', this.onResize);
    this.bindNetwork();
  }

  private onResize = (): void => {
    this.world.resize();
    this.viewModel.resize(window.innerWidth / Math.max(1, window.innerHeight));
  };

  // ------------------------------------------------------------------- rede

  private bindNetwork(): void {
    const on = (event: string, handler: (p: any) => void): void => {
      this.unsubscribes.push(this.net.on(event, handler));
    };
    on(Events.ROOM_STATE, (state: RoomStateMessage) => this.onRoomState(state));
    on(Events.SNAPSHOT, (snap: WorldSnapshot) => this.onSnapshot(snap));
    on(Events.SHOT, (shot: ShotEvent) => this.onShot(shot));
    on(Events.DAMAGE, (dmg: DamageEvent) => this.onDamage(dmg));
    on(Events.DEATH, (death: DeathEvent) => this.onDeath(death));
    on(Events.ROUND_END, (end: RoundEndEvent) => this.onRoundEnd(end));
    on(Events.MATCH_END, (result: MatchResult) => this.onMatchEnd(result));
  }

  private onRoomState(state: RoomStateMessage): void {
    this.myId = state.youId;
    const me = state.players.find((p) => p.id === state.youId);
    const them = state.players.find((p) => p.id !== state.youId);
    this.myName = me?.name ?? 'Voce';
    this.theirName = them?.name ?? 'Adversario';
    this.myScore = me?.score ?? 0;
    this.theirScore = them?.score ?? 0;
    this.hooks.onRoomState(state);

    if (them && !them.connected && this.running) {
      this.hud.showEvent('ADVERSARIO DESCONECTADO', 'neutral', 3200);
      this.ui.say(`${them.name} caiu. Esperando reconexao...`, 'info');
    }
    // Remove bonecos de quem saiu de vez.
    for (const [id, actor] of this.actors) {
      if (!state.players.some((p) => p.id === id)) {
        actor.dispose();
        this.actors.delete(id);
      }
    }
  }

  private onSnapshot(snap: WorldSnapshot): void {
    const now = performance.now();
    this.interp.push(snap, now);

    const me = snap.players.find((p) => p.id === this.myId);
    if (!me) return;

    const frozen = snap.phase !== MatchPhase.PLAYING || !me.alive;
    this.predict.reconcile(me, frozen);

    // Municao: a verdade e do servidor; os tiros ainda nao confirmados sao descontados.
    this.localShots = this.localShots.filter((s) => s > me.lastProcessedSeq);
    this.predictedAmmo = Math.max(0, me.ammo - this.localShots.length);
    this.predictedReserve = me.reserve;

    // Som de recarga a partir da transicao de estado autoritativa.
    if (me.reloadEndsAt > 0 && this.reloadEndsAt === 0) {
      this.audio.reloadStart();
    }
    if (me.reloadEndsAt === 0 && this.reloadEndsAt > 0 && me.ammo > this.lastSnapshotAmmo) {
      this.audio.reloadEnd();
    }
    this.reloadEndsAt = me.reloadEndsAt;
    this.lastSnapshotAmmo = me.ammo;

    if (me.lastProcessedSeq >= this.weaponRequestSeq && me.weapon !== this.localWeapon) {
      this.localWeapon = me.weapon;
      this.viewModel.select(me.weapon);
      this.input.weapon = me.weapon;
    }

    if (snap.phase !== this.phase) this.onPhaseChange(this.phase, snap.phase, me);
    this.phase = snap.phase;
    this.phaseEndsAt = snap.phaseEndsAt;
    this.round = snap.round;
    this.alive = me.alive;

    if (!this.wasAlive && me.alive) this.respawnLocal(me);
    this.wasAlive = me.alive;

    this.hud.setVitals(me.hp, me.armor);
    const them = snap.players.find((p) => p.id !== this.myId);
    this.myScore = me.score;
    this.theirScore = them?.score ?? this.theirScore;
  }

  private onPhaseChange(from: MatchPhase, to: MatchPhase, me: PlayerSnapshot): void {
    if (to === MatchPhase.COUNTDOWN) {
      // Round novo: o servidor ja reposicionou e reorientou o jogador. A camera
      // tem que obedecer, senao o jogador nasce olhando para tras.
      this.respawnLocal(me);
      this.lastCountdownNumber = -1;
      this.hud.clearEvent();
    }
    if (to === MatchPhase.PLAYING && from === MatchPhase.COUNTDOWN) {
      this.hud.setPhaseText('VAI!');
      this.audio.countdownBeep(true);
      window.setTimeout(() => {
        if (this.phase === MatchPhase.PLAYING) this.hud.setPhaseText(null);
      }, 700);
    }
    if (to === MatchPhase.WAITING_FOR_PLAYERS && from !== MatchPhase.MATCH_END) {
      this.hud.setPhaseText(null);
      this.hud.showEvent('PARTIDA PAUSADA', 'neutral', 4000);
    }
  }

  private respawnLocal(me: PlayerSnapshot): void {
    this.predict.reset(me.pos);
    this.input.setAngles(me.yaw, me.pitch);
    this.localShots.length = 0;
    this.predictedAmmo = me.ammo;
    this.predictedReserve = me.reserve;
    this.localNextFireAt = 0;
    this.reloadEndsAt = 0;
    this.weaponRequestSeq = -1;
    this.fireHeld = true; // exige soltar o gatilho depois de renascer
  }

  private onShot(shot: ShotEvent): void {
    const mine = shot.shooterId === this.myId;
    const origin = mine
      ? this.viewModel.muzzleWorld(this.world.camera, this.tmpVec).clone()
      : new THREE.Vector3(shot.origin.x, shot.origin.y, shot.origin.z);

    for (const impact of shot.impacts) {
      this.effects.tracer(origin, impact.p);
      if (impact.kind === 'PLAYER') this.effects.impact(impact.p, true);
      else if (impact.kind === 'WALL') {
        this.effects.impact(impact.p, false);
        this.audio.impact(impact.p);
      }
    }
    if (!mine) {
      // O disparo do adversario e espacializado: da para ouvir de onde veio.
      this.audio.shot(shot.weapon, shot.origin);
      this.effects.muzzleFlash(
        new THREE.Vector3(shot.origin.x, shot.origin.y, shot.origin.z),
      );
    }
  }

  private onDamage(dmg: DamageEvent): void {
    if (dmg.targetId === this.myId) {
      this.hud.damageFlash();
      this.audio.tookDamage();
      if (dmg.hp >= 0) this.hud.setVitals(dmg.hp, dmg.armor);
    } else if (dmg.attackerId === this.myId) {
      this.hud.hitmarker();
      this.audio.hitConfirm();
    }
  }

  private onDeath(death: DeathEvent): void {
    this.diedThisRound = death.victimId === this.myId;
    const actor = this.actors.get(death.victimId);
    const at = actor ? actor.group.position : undefined;
    this.audio.death(at ? { x: at.x, y: at.y, z: at.z } : undefined);

    if (death.victimId === this.myId) {
      this.hud.showEvent('ELIMINADO', 'lose', 3000);
      this.input.releaseAll();
    } else if (death.killerId === null) {
      // Morte sem abatedor (queda). Creditar o abate a quem nao atirou seria
      // mentira na tela do jogador.
      this.hud.addKillfeed(`${this.theirName} caiu`);
    } else {
      const region = death.region === 'HEAD' ? ' (na cabeca)' : '';
      const autor = death.killerId === this.myId ? this.myName : this.theirName;
      const vitima = death.killerId === this.myId ? this.theirName : this.myName;
      this.hud.addKillfeed(`${autor} eliminou ${vitima}${region}`);
    }
    if (death.trade) this.hud.addKillfeed('TROCA: os dois cairam juntos');
  }

  private onRoundEnd(end: RoundEndEvent): void {
    // Morte e fim de round chegam no mesmo tick. Sem este atraso, "ELIMINADO"
    // aparece e some no mesmo quadro, e o jogador nunca entende o que houve.
    const atraso = this.diedThisRound ? 1300 : 0;
    this.diedThisRound = false;
    if (atraso > 0) {
      window.setTimeout(() => this.mostrarFimDeRound(end), atraso);
      return;
    }
    this.mostrarFimDeRound(end);
  }

  private mostrarFimDeRound(end: RoundEndEvent): void {
    if (end.reason === 'TRADE' || end.winnerId === null) {
      this.hud.showEvent('ROUND EMPATADO', 'neutral', 3000);
    } else if (end.winnerId === this.myId) {
      this.hud.showEvent('ROUND VENCIDO', 'win', 3000);
      this.audio.roundWon();
    } else {
      this.hud.showEvent('ROUND PERDIDO', 'lose', 3000);
      this.audio.roundLost();
    }
    if (end.reason === 'DISCONNECT') this.hud.addKillfeed('Round por desconexao');
    if (end.reason === 'TIMEOUT') this.hud.addKillfeed('Tempo esgotado');
  }

  private onMatchEnd(result: MatchResult): void {
    this.hud.setPhaseText(null);
    this.hud.clearEvent();
    if (result.winnerId === this.myId) this.audio.matchWon();
    else if (result.winnerId) this.audio.matchLost();
    this.input.exitLock();
    this.hooks.onMatchEnd(result);
  }

  // ------------------------------------------------------------------ ciclo

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastFrame = performance.now();
    this.accumulator = 0;
    this.hud.show();
    this.ui.setPauseHint(!this.input.locked);
    this.world.resize();
    this.viewModel.resize(window.innerWidth / Math.max(1, window.innerHeight));
    this.rafId = requestAnimationFrame(this.frame);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
    this.hud.hide();
    this.ui.setPauseHint(false);
    this.ui.setDebug(null);
    this.input.exitLock();
    this.interp.clear();
    for (const actor of this.actors.values()) actor.dispose();
    this.actors.clear();
  }

  requestLock(): void {
    this.audio.resume();
    this.input.requestLock();
  }

  applySettings(settings: Settings): void {
    this.settings = settings;
    this.world.setQuality(settings.quality);
    this.audio.setVolume(settings.volume);
  }

  private frame = (now: number): void => {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.frame);

    let frameDt = now - this.lastFrame;
    this.lastFrame = now;
    // Aba em segundo plano devolve um dt gigante. Sem este teto, o jogador
    // "teleporta" ao voltar e o servidor descarta tudo por orcamento de tempo.
    if (frameDt > 250) frameDt = 250;

    this.accumulator += frameDt;
    let steps = 0;
    // O teto de passos acompanha o teto de frameDt (250ms / 16.67ms = 15).
    // Se fosse menor, um PC fraco simularia menos tempo do que o relogio real e
    // o jogador andaria em camera lenta sem entender por que.
    while (this.accumulator >= INPUT_STEP_MS && steps < MAX_STEPS_PER_FRAME) {
      this.accumulator -= INPUT_STEP_MS;
      steps++;
      this.stepInput(INPUT_STEP_MS);
    }
    if (steps === MAX_STEPS_PER_FRAME) this.accumulator = 0;

    this.flushInput(now);
    this.renderFrame(frameDt / 1000, now);
  };

  /** Amostragem de input em passo fixo: 60Hz, independente do FPS de video. */
  private stepInput(stepMs: number): void {
    const cmd = this.input.buildCommand(++this.seq, stepMs);
    const frozen = this.phase !== MatchPhase.PLAYING || !this.alive;

    if (cmd.weapon !== this.localWeapon) {
      this.localWeapon = cmd.weapon;
      this.weaponRequestSeq = cmd.seq;
      this.viewModel.select(cmd.weapon);
      this.localNextFireAt = this.interp.serverTime(performance.now()) + EQUIP_MS;
    }

    this.predict.apply(cmd, frozen);
    this.outgoing.push(cmd);
    if (this.outgoing.length > 90) this.outgoing.shift();

    this.predictFire(cmd, frozen);
    this.input.recoverRecoil(stepMs / 1000);
  }

  /**
   * Feedback imediato do disparo. NAO decide acerto nem dano - so fogacho, som,
   * coice e o contador de municao, para o tiro nao parecer travado enquanto o
   * pacote viaja ate o servidor e volta.
   */
  private predictFire(cmd: InputCommand, frozen: boolean): void {
    const pressed = (cmd.buttons & Button.FIRE) !== 0;
    const wasHeld = this.fireHeld;
    this.fireHeld = pressed;
    if (!pressed || frozen) return;

    const weapon = getWeapon(cmd.weapon);
    if (!weapon.automatic && wasHeld) return;

    const serverNow = this.interp.serverTime(performance.now());
    if (this.reloadEndsAt > 0) return;
    if (serverNow < this.localNextFireAt) return;

    if (this.predictedAmmo <= 0) {
      if (serverNow - this.lastDryFire > 320) {
        this.lastDryFire = serverNow;
        this.audio.dryFire();
        this.hud.showEvent('SEM MUNICAO - APERTE R', 'neutral', 1400);
      }
      this.localNextFireAt = serverNow + 260;
      return;
    }

    this.predictedAmmo -= 1;
    this.localShots.push(cmd.seq);
    this.localNextFireAt = serverNow + weapon.fireIntervalMs;

    this.audio.shot(cmd.weapon);
    this.viewModel.kick();
    this.effects.muzzleFlash(this.viewModel.muzzleWorld(this.world.camera, this.tmpVec));
    this.input.addRecoil(weapon.recoil, (Math.random() - 0.5) * weapon.recoil * 0.7);
  }

  private flushInput(now: number): void {
    if (now - this.lastSend < SEND_INTERVAL_MS) return;
    this.lastSend = now;
    if (this.outgoing.length === 0) return;
    // Reenvia os ultimos comandos: se um pacote se perder, o proximo cobre.
    const start = Math.max(0, this.outgoing.length - RESEND_WINDOW);
    this.net.sendInput(this.outgoing.slice(start));
    this.outgoing.length = 0;
  }

  private renderFrame(dt: number, now: number): void {
    const camera = this.world.camera;
    const pos = this.predict.renderPosition(dt);
    camera.rotation.order = 'YXZ';
    camera.position.set(pos.x, pos.y + GAME.PLAYER.EYE_HEIGHT, pos.z);
    camera.rotation.y = this.input.yaw;
    camera.rotation.x = this.input.pitch;

    this.updateOpponents(now, dt);

    const speed = Math.hypot(this.predict.state.vel.x, this.predict.state.vel.z);
    const reloading = this.reloadEndsAt > 0;
    this.viewModel.update(dt, speed, reloading, 0, 0);
    this.effects.update(dt);
    this.world.update(dt);
    this.audio.updateListener(camera.position, dirFromAngles(this.input.yaw, this.input.pitch));

    if (this.phase === MatchPhase.PLAYING && this.alive && speed > 0.6 && this.predict.state.onGround) {
      this.audio.step(now, speed > GAME.PLAYER.WALK_SPEED + 0.4);
    }

    this.updateHud(dt, now, speed);
    this.world.render();
    // A arma vai por ultimo, em passe proprio: nunca some dentro de parede.
    this.viewModel.render(this.world.renderer);
  }

  private updateOpponents(now: number, dt: number): void {
    const snapshot = this.interp.latest;
    if (!snapshot) return;
    for (const p of snapshot.players) {
      if (p.id === this.myId) continue;
      let actor = this.actors.get(p.id);
      if (!actor) {
        actor = new PlayerActor(p.name, 0xd9736f, 0xf2b134);
        actor.setDebug(this.settings.debug);
        this.world.scene.add(actor.group);
        this.actors.set(p.id, actor);
      }
      const sample = this.interp.sample(p.id, now) ?? p;
      actor.group.visible = sample.connected;
      actor.update(sample.pos, sample.yaw, sample.speed, sample.alive, dt);
      if (sample.alive && sample.speed > 0.8) {
        this.audio.step(now, sample.speed > GAME.PLAYER.WALK_SPEED + 0.4, sample.pos);
      }
    }
  }

  private updateHud(dt: number, now: number, speed: number): void {
    this.hud.setWeapon(this.localWeapon, this.predictedAmmo, this.predictedReserve);
    this.hud.setScore(this.myName, this.myScore, this.theirName, this.theirScore, this.round);
    this.hud.setNet(this.net.ping, this.fps(dt));

    const weapon = getWeapon(this.localWeapon);
    this.hud.setSpread(speed > 1.5 || !this.predict.state.onGround || weapon.slot === 2);

    const serverNow = this.interp.serverTime(now);
    if (this.reloadEndsAt > 0) {
      const total = weapon.reloadMs;
      const restante = this.reloadEndsAt - serverNow;
      this.hud.setReload(1 - Math.max(0, Math.min(1, restante / total)));
    } else {
      this.hud.setReload(null);
    }

    if (this.phase === MatchPhase.COUNTDOWN && this.phaseEndsAt > 0) {
      const restante = Math.max(0, this.phaseEndsAt - serverNow);
      const n = Math.ceil(restante / 1000);
      this.hud.setPhaseText(String(Math.max(1, n)));
      if (n !== this.lastCountdownNumber && n > 0 && n <= 3) {
        this.lastCountdownNumber = n;
        this.audio.countdownBeep(false);
      }
    } else if (this.phase !== MatchPhase.PLAYING) {
      if (this.phase === MatchPhase.ROUND_END) this.hud.setPhaseText(null);
    }

    this.hud.update(dt);

    if (this.settings.debug) {
      const p = this.predict.state.pos;
      this.ui.setDebug(
        [
          `fase      ${this.phase}  round ${this.round}`,
          `pos       ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)}`,
          `vel       ${speed.toFixed(2)} m/s  chao=${this.predict.state.onGround}`,
          `olhar     yaw=${this.input.yaw.toFixed(3)} pitch=${this.input.pitch.toFixed(3)}`,
          `ping      ${Math.round(this.net.ping)} ms`,
          `fps       ${Math.round(this.fps(dt))}`,
          `pendentes ${this.predict.pendingCount} cmds`,
          `correcao  ${this.predict.lastCorrection.toFixed(3)} m (snaps ${this.predict.hardSnaps})`,
          `municao   ${this.predictedAmmo}/${this.predictedReserve}`,
          `vivo      ${this.alive}`,
          `jogadores ${this.actors.size + 1}`,
        ].join('\n'),
      );
    }
  }

  private fps(dt: number): number {
    this.frameTimes.push(dt);
    if (this.frameTimes.length > 40) this.frameTimes.shift();
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    return avg > 0 ? 1 / avg : 0;
  }

  dispose(): void {
    this.stop();
    window.removeEventListener('resize', this.onResize);
    for (const off of this.unsubscribes) off();
    this.unsubscribes.length = 0;
    this.input.dispose();
    this.effects.dispose();
    this.world.dispose();
  }
}
