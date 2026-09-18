const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Elemento ausente: #${id}`);
  return el as T;
};

export type Screen = 'menu' | 'lobby' | 'matchend' | 'none';

/** Telas, modais e mensagens. Mantido fora do loop de jogo de proposito. */
export class UI {
  readonly menu = $('menu');
  readonly lobby = $('lobby');
  readonly matchend = $('matchend');
  readonly modal = $('modal');
  readonly pauseHint = $('pause-hint');
  readonly toast = $('toast');
  readonly connection = $('connection-overlay');
  readonly debug = $('debug');

  readonly nameInput = $<HTMLInputElement>('name-input');
  readonly codeInput = $<HTMLInputElement>('code-input');
  readonly roomCode = $('room-code');
  readonly lobbyStatus = $('lobby-status');
  readonly copyHint = $('copy-hint');
  readonly matchResult = $('match-result');
  readonly matchDetail = $('match-detail');
  readonly rematchStatus = $('rematch-status');
  readonly serverLabel = $('server-label');
  readonly modalTitle = $('modal-title');
  readonly modalBody = $('modal-body');
  readonly connectionText = $('connection-text');

  private toastTimer: number | null = null;

  show(screen: Screen): void {
    this.menu.classList.toggle('hidden', screen !== 'menu');
    this.lobby.classList.toggle('hidden', screen !== 'lobby');
    this.matchend.classList.toggle('hidden', screen !== 'matchend');
  }

  showModal(title: string, html: string): void {
    this.modalTitle.textContent = title;
    this.modalBody.innerHTML = html;
    this.modal.classList.remove('hidden');
  }

  hideModal(): void {
    this.modal.classList.add('hidden');
  }

  get modalOpen(): boolean {
    return !this.modal.classList.contains('hidden');
  }

  setPauseHint(visible: boolean): void {
    this.pauseHint.classList.toggle('hidden', !visible);
  }

  setConnecting(text: string | null): void {
    if (text === null) {
      this.connection.classList.add('hidden');
      return;
    }
    this.connectionText.textContent = text;
    this.connection.classList.remove('hidden');
  }

  /** Nunca deixar erro silencioso: toda falha vira mensagem legivel na tela. */
  say(message: string, kind: 'erro' | 'info' = 'erro', ms = 4200): void {
    this.toast.textContent = message;
    this.toast.classList.toggle('info', kind === 'info');
    this.toast.classList.remove('hidden');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toast.classList.add('hidden'), ms);
  }

  setSlots(players: Array<{ name: string; connected: boolean }>): void {
    for (let i = 0; i < 2; i++) {
      const slot = document.getElementById(`slot-${i}`);
      if (!slot) continue;
      const nameEl = slot.querySelector('.slot-name') as HTMLElement;
      const p = players[i];
      if (p) {
        nameEl.textContent = p.connected ? p.name : `${p.name} (offline)`;
        slot.classList.toggle('filled', p.connected);
      } else {
        nameEl.textContent = 'Aguardando...';
        slot.classList.remove('filled');
      }
    }
  }

  setDebug(text: string | null): void {
    if (text === null) {
      this.debug.classList.add('hidden');
      return;
    }
    this.debug.classList.remove('hidden');
    this.debug.textContent = text;
  }
}

export const HELP_HTML = `
<h4>OBJETIVO</h4>
Vence quem ganhar 5 rounds. Cada round acaba quando um dos dois cai.
<h4>CONTROLES</h4>
<kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> andar &middot;
<kbd>Shift</kbd> correr &middot; <kbd>Espaco</kbd> pular<br>
<kbd>Mouse</kbd> mirar &middot; <kbd>Clique</kbd> atirar &middot; <kbd>R</kbd> recarregar<br>
<kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> trocar de arma &middot; <kbd>Esc</kbd> liberar o mouse &middot; <kbd>F3</kbd> modo debug
<h4>ARMAS</h4>
<b>MARE .9</b> pistola precisa, saque rapido.<br>
<b>LADEIRA</b> rifle automatico: 5 tiros no corpo, 2 na cabeca.<br>
<b>PELO 12</b> escopeta: devastadora de perto, inutil de longe.
<h4>DICAS DO CENTRO ANTIGO</h4>
O beco dos casaroes flanqueia quem fica na praca.
O terraco da ladeira da altura, mas te deixa exposto.
O coreto no meio da praca e a unica cobertura de quem atravessa.
`;
