import { GAME, getWeapon } from '@bahia/shared';

const $ = (id: string): HTMLElement => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Elemento de HUD ausente: #${id}`);
  return el;
};

/**
 * HUD proprio do BAHIA STRIKE. Toda a leitura vem do estado AUTORITATIVO do
 * servidor (ou da predicao local explicita, no caso da municao), nunca de um
 * palpite do renderizador.
 */
export class HUD {
  private root = $('hud');
  private hpBar = $('hp-bar');
  private hpValue = $('hp-value');
  private armorBar = $('armor-bar');
  private armorValue = $('armor-value');
  private ammoBox = $('ammo');
  private ammoMag = $('ammo-mag');
  private ammoReserve = $('ammo-reserve');
  private weaponName = $('weapon-name');
  private reloadBar = $('reload-bar');
  private reloadFill = $('reload-bar').querySelector('i') as HTMLElement;
  private slots = Array.from($('weapon-slots').children) as HTMLElement[];
  private scoreMe = $('score-me');
  private scoreThem = $('score-them');
  private nameMe = $('score-name-me');
  private nameThem = $('score-name-them');
  private roundLabel = $('round-label');
  private roundTarget = $('round-target');
  private phaseBanner = $('phase-banner');
  private phaseText = $('phase-text');
  private eventBanner = $('event-banner');
  private pingValue = $('ping-value');
  private fpsValue = $('fps-value');
  private damageFlashEl = $('damage-flash');
  private hitmarkerEl = $('hitmarker');
  private killfeedEl = $('killfeed');
  private crosshair = $('crosshair');

  private eventTimer = 0;
  private hitTimer = 0;
  private flashTimer = 0;

  show(): void {
    this.root.classList.remove('hidden');
  }

  hide(): void {
    this.root.classList.add('hidden');
    this.eventBanner.classList.add('hidden');
    this.phaseBanner.classList.add('hidden');
    this.killfeedEl.innerHTML = '';
  }

  setVitals(hp: number, armor: number): void {
    const hpPct = Math.max(0, Math.min(100, (hp / GAME.MAX_HP) * 100));
    const armorPct = Math.max(0, Math.min(100, (armor / GAME.MAX_ARMOR) * 100));
    this.hpBar.style.width = `${hpPct}%`;
    this.armorBar.style.width = `${armorPct}%`;
    this.hpValue.textContent = String(Math.max(0, Math.round(hp)));
    this.armorValue.textContent = String(Math.max(0, Math.round(armor)));
    this.hpBar.style.background = hp <= 30 ? '#d9736f' : hp <= 60 ? '#e8b44a' : '#5f9e6e';
  }

  setWeapon(slot: number, ammo: number, reserve: number): void {
    const w = getWeapon(slot);
    this.weaponName.textContent = w.name;
    this.ammoMag.textContent = String(Math.max(0, ammo));
    this.ammoReserve.textContent = `/ ${Math.max(0, reserve)}`;
    this.ammoBox.classList.toggle('low', ammo <= Math.ceil(w.magazine * 0.25));
    this.slots.forEach((el) => {
      el.classList.toggle('active', Number(el.dataset.slot) === slot);
    });
  }

  setReload(progress: number | null): void {
    if (progress === null) {
      this.reloadBar.classList.add('hidden');
      return;
    }
    this.reloadBar.classList.remove('hidden');
    this.reloadFill.style.width = `${Math.max(0, Math.min(1, progress)) * 100}%`;
  }

  setScore(myName: string, myScore: number, theirName: string, theirScore: number, round: number): void {
    this.nameMe.textContent = myName.toUpperCase();
    this.nameThem.textContent = theirName.toUpperCase();
    this.scoreMe.textContent = String(myScore);
    this.scoreThem.textContent = String(theirScore);
    this.roundLabel.textContent = `ROUND ${round}`;
    this.roundTarget.textContent = `ATE ${GAME.ROUNDS_TO_WIN}`;
  }

  setPhaseText(text: string | null): void {
    if (text === null) {
      this.phaseBanner.classList.add('hidden');
      return;
    }
    this.phaseBanner.classList.remove('hidden');
    this.phaseText.textContent = text;
  }

  showEvent(text: string, kind: 'win' | 'lose' | 'neutral', durationMs = 2600): void {
    this.eventBanner.textContent = text;
    this.eventBanner.className = kind;
    this.eventBanner.classList.remove('hidden');
    this.eventTimer = durationMs / 1000;
  }

  clearEvent(): void {
    this.eventBanner.classList.add('hidden');
    this.eventTimer = 0;
  }

  addKillfeed(text: string): void {
    const line = document.createElement('div');
    line.className = 'kill-line';
    line.textContent = text;
    this.killfeedEl.prepend(line);
    while (this.killfeedEl.children.length > 4) {
      this.killfeedEl.lastElementChild?.remove();
    }
    setTimeout(() => line.remove(), 6000);
  }

  setNet(ping: number, fps: number): void {
    this.pingValue.textContent = `PING ${Math.round(ping)} ms`;
    this.pingValue.classList.toggle('bad', ping > 120);
    this.fpsValue.textContent = `${Math.round(fps)} FPS`;
    this.fpsValue.classList.toggle('bad', fps < 40);
  }

  setSpread(wide: boolean): void {
    this.crosshair.classList.toggle('wide', wide);
  }

  damageFlash(): void {
    this.damageFlashEl.style.opacity = '1';
    this.flashTimer = 0.28;
  }

  hitmarker(): void {
    this.hitmarkerEl.classList.remove('hidden');
    this.hitTimer = 0.12;
  }

  update(dt: number): void {
    if (this.eventTimer > 0) {
      this.eventTimer -= dt;
      if (this.eventTimer <= 0) this.eventBanner.classList.add('hidden');
    }
    if (this.hitTimer > 0) {
      this.hitTimer -= dt;
      if (this.hitTimer <= 0) this.hitmarkerEl.classList.add('hidden');
    }
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) this.damageFlashEl.style.opacity = '0';
    }
  }
}
