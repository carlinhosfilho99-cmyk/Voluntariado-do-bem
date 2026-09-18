import { Events, MatchPhase, type MatchResult, type RoomErrorMessage, type RoomStateMessage } from '@bahia/shared';
import { NetClient } from './net/NetClient.js';
import { Game } from './game/Game.js';
import { HUD } from './ui/HUD.js';
import { HELP_HTML, UI } from './ui/UI.js';
import { AudioEngine } from './audio/Audio.js';
import { clearToken, loadSettings, loadToken, saveSettings, saveToken } from './game/Settings.js';

const canvas = document.getElementById('viewport') as HTMLCanvasElement;
const ui = new UI();
const hud = new HUD();
const net = new NetClient();
const audio = new AudioEngine();
const settings = loadSettings();
audio.setVolume(settings.volume);

let game: Game | null = null;
let currentCode: string | null = null;
let pendingJoinCode: string | null = null;
let matchOver = false;
let rematchRequested = false;

ui.serverLabel.textContent = new URL(net.url).host;
ui.nameInput.value = settings.name || sugerirNome();

// ---------------------------------------------------------------- roteamento

/** Aceita /join/BAH123, #BAH123 e ?sala=BAH123 - o convite pode vir de qualquer lugar. */
function codigoDaUrl(): string | null {
  const path = window.location.pathname.match(/\/join\/([A-Za-z0-9]{6})/);
  if (path) return path[1].toUpperCase();
  const query = new URLSearchParams(window.location.search).get('sala');
  if (query) return query.toUpperCase();
  const hash = window.location.hash.replace('#', '');
  if (/^[A-Za-z0-9]{6}$/.test(hash)) return hash.toUpperCase();
  return null;
}

function linkDeConvite(code: string): string {
  return `${window.location.origin}/join/${code}`;
}

// -------------------------------------------------------------------- acoes

function nomeEscolhido(): string | null {
  const nome = ui.nameInput.value.trim().slice(0, 16);
  if (nome.length === 0) {
    ui.say('Escreva um nome antes de entrar.');
    ui.nameInput.focus();
    return null;
  }
  settings.name = nome;
  saveSettings(settings);
  return nome;
}

async function garantirConexao(): Promise<boolean> {
  if (net.connected) return true;
  ui.setConnecting('Conectando ao servidor...');
  try {
    await net.connect();
    ui.setConnecting(null);
    return true;
  } catch (err) {
    ui.setConnecting(null);
    console.error('[NETWORK] falha ao conectar', err);
    ui.say('Nao foi possivel conectar ao servidor. Tente de novo em instantes.');
    return false;
  }
}

async function criarPartida(): Promise<void> {
  const nome = nomeEscolhido();
  if (!nome) return;
  if (!(await garantirConexao())) return;
  ui.setConnecting('Criando sala...');
  net.createRoom(nome);
}

async function entrarPartida(codigo: string): Promise<void> {
  const nome = nomeEscolhido();
  if (!nome) return;
  const code = codigo.trim().toUpperCase();
  if (!/^BAH[0-9A-Z]{3}$/.test(code)) {
    ui.say('Codigo invalido. O formato e BAH123.');
    return;
  }
  if (!(await garantirConexao())) return;
  ui.setConnecting('Entrando na sala...');
  pendingJoinCode = code;
  net.joinRoom(code, nome, loadToken(code));
}

function voltarAoMenu(): void {
  net.leave();
  if (currentCode) clearToken(currentCode);
  game?.stop();
  currentCode = null;
  matchOver = false;
  rematchRequested = false;
  history.replaceState(null, '', '/');
  ui.show('menu');
  ui.setPauseHint(false);
}

// ------------------------------------------------------------------ eventos

net.on(Events.ROOM_STATE, (state: RoomStateMessage) => {
  ui.setConnecting(null);
  currentCode = state.code;
  pendingJoinCode = null;
  if (state.youToken) saveToken(state.code, state.youToken);

  ui.roomCode.textContent = state.code;
  ui.setSlots(state.players.map((p) => ({ name: p.name, connected: p.connected })));
  history.replaceState(null, '', `/join/${state.code}`);

  if (!game) {
    game = new Game(canvas, net, settings, hud, ui, audio, {
      onMatchEnd: mostrarFimDePartida,
      onRoomState: () => {},
    });
  }
  game.start();

  const esperando = state.phase === MatchPhase.WAITING_FOR_PLAYERS;
  const conectados = state.players.filter((p) => p.connected).length;

  if (state.phase === MatchPhase.MATCH_END) {
    // A tela de fim de partida e controlada pelo evento MATCH_END.
    const outro = state.players.find((p) => p.id !== state.youId);
    ui.rematchStatus.textContent = rematchRequested
      ? outro?.ready
        ? 'Comecando...'
        : `Esperando ${outro?.name ?? 'o adversario'} aceitar...`
      : '';
    return;
  }

  if (esperando) {
    matchOver = false;
    rematchRequested = false;
    ui.show('lobby');
    ui.lobbyStatus.textContent =
      conectados < 2
        ? 'Esperando o segundo jogador entrar.'
        : 'Adversario conectado. A partida comeca em instantes...';
    ui.setPauseHint(false);
  } else {
    ui.show('none');
    ui.setPauseHint(true);
  }
});

net.on(Events.ROOM_ERROR, (err: RoomErrorMessage) => {
  ui.setConnecting(null);
  ui.say(err.message);
  if (pendingJoinCode && (err.code === 'NOT_FOUND' || err.code === 'FULL')) {
    // Convite velho: limpa o token guardado para nao insistir num slot morto.
    clearToken(pendingJoinCode);
    pendingJoinCode = null;
  }
  if (!currentCode) ui.show('menu');
});

net.on('net:disconnected', (reason: string) => {
  console.warn('[NETWORK] desconectado:', reason);
  if (!currentCode) return;
  ui.setConnecting('Conexao perdida. Reconectando...');
});

net.on('net:connected', () => {
  ui.setConnecting(null);
  // Reconexao automatica: volta para a mesma sala usando o token da sessao.
  if (currentCode) {
    const nome = settings.name || 'Jogador';
    net.joinRoom(currentCode, nome, loadToken(currentCode));
    ui.say('Reconectado.', 'info', 2200);
  }
});

net.on('net:error', () => {
  if (currentCode) ui.setConnecting('Servidor indisponivel. Tentando de novo...');
});

function mostrarFimDePartida(result: MatchResult): void {
  matchOver = true;
  rematchRequested = false;
  const meuId = game?.myId ?? '';
  const meu = result.scores[meuId] ?? 0;
  const outro = Object.entries(result.scores).find(([id]) => id !== meuId)?.[1] ?? 0;

  if (result.winnerId === meuId) {
    ui.matchResult.textContent = 'VITORIA';
    ui.matchResult.style.color = '#f2b134';
  } else if (result.winnerId === null) {
    ui.matchResult.textContent = 'EMPATE';
    ui.matchResult.style.color = '#f4efe3';
  } else {
    ui.matchResult.textContent = 'DERROTA';
    ui.matchResult.style.color = '#d9736f';
  }
  ui.matchDetail.textContent =
    result.reason === 'FORFEIT'
      ? `${meu} x ${outro} - o adversario saiu da partida`
      : `${meu} x ${outro}`;
  ui.rematchStatus.textContent = '';
  ui.show('matchend');
  ui.setPauseHint(false);
}

// -------------------------------------------------------------------- botoes

document.getElementById('btn-create')!.addEventListener('click', () => void criarPartida());
document.getElementById('btn-join')!.addEventListener('click', () => {
  void entrarPartida(ui.codeInput.value);
});
ui.codeInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') void entrarPartida(ui.codeInput.value);
});
ui.nameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') void criarPartida();
});

document.getElementById('btn-copy')!.addEventListener('click', async () => {
  if (!currentCode) return;
  const link = linkDeConvite(currentCode);
  try {
    await navigator.clipboard.writeText(link);
    ui.copyHint.textContent = 'Link copiado! Cole no WhatsApp do seu amigo.';
  } catch {
    // clipboard exige contexto seguro (HTTPS): mostra o link para copiar na mao.
    ui.copyHint.textContent = link;
    ui.say('Copie o link manualmente (o navegador bloqueou a copia).', 'info');
  }
});

document.getElementById('btn-leave')!.addEventListener('click', voltarAoMenu);
document.getElementById('btn-menu')!.addEventListener('click', voltarAoMenu);

document.getElementById('btn-rematch')!.addEventListener('click', () => {
  if (!matchOver) return;
  rematchRequested = true;
  net.rematch();
  ui.rematchStatus.textContent = 'Esperando o adversario aceitar...';
});

document.getElementById('btn-help')!.addEventListener('click', () => {
  ui.showModal('COMO JOGAR', HELP_HTML);
});

document.getElementById('btn-settings')!.addEventListener('click', abrirConfiguracoes);
document.getElementById('btn-modal-close')!.addEventListener('click', () => ui.hideModal());

function abrirConfiguracoes(): void {
  ui.showModal(
    'CONFIGURACOES',
    `<div class="setting"><span>Sensibilidade do mouse</span>
       <input id="cfg-sens" type="range" min="0.2" max="3" step="0.05" value="${settings.sensitivity}"></div>
     <div class="setting"><span>Volume</span>
       <input id="cfg-vol" type="range" min="0" max="1" step="0.05" value="${settings.volume}"></div>
     <div class="setting"><span>Qualidade grafica</span>
       <select id="cfg-quality">
         <option value="baixa">Baixa</option>
         <option value="media">Media</option>
         <option value="alta">Alta</option>
       </select></div>
     <p style="opacity:.6;font-size:11px">Baixa desliga sombras e enfeites do cenario. Use se o jogo estiver travando.</p>`,
  );
  const sens = document.getElementById('cfg-sens') as HTMLInputElement;
  const vol = document.getElementById('cfg-vol') as HTMLInputElement;
  const qual = document.getElementById('cfg-quality') as HTMLSelectElement;
  qual.value = settings.quality;

  const aplicar = (): void => {
    settings.sensitivity = Number(sens.value);
    settings.volume = Number(vol.value);
    settings.quality = qual.value as typeof settings.quality;
    saveSettings(settings);
    audio.setVolume(settings.volume);
    game?.applySettings(settings);
  };
  sens.addEventListener('input', aplicar);
  vol.addEventListener('input', aplicar);
  qual.addEventListener('change', aplicar);
}

// Clicar na tela volta para o jogo (pointer lock precisa de gesto do usuario).
ui.pauseHint.addEventListener('click', () => {
  if (ui.modalOpen) return;
  game?.requestLock();
});
canvas.addEventListener('click', () => {
  if (ui.modalOpen || matchOver) return;
  if (!ui.lobby.classList.contains('hidden')) return;
  game?.requestLock();
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && ui.modalOpen) ui.hideModal();
});

// Erro nao tratado nunca pode virar tela preta silenciosa.
window.addEventListener('error', (e) => {
  console.error('[CLIENTE] erro nao tratado', e.error ?? e.message);
  ui.say('Algo quebrou no cliente. Recarregue a pagina (F5).');
});
window.addEventListener('unhandledrejection', (e) => {
  console.error('[CLIENTE] promessa rejeitada', e.reason);
});

function sugerirNome(): string {
  const nomes = ['Carlos', 'Dandara', 'Jorge', 'Iara', 'Vitor', 'Luana', 'Caio', 'Bia'];
  return nomes[Math.floor(Math.random() * nomes.length)];
}

// ------------------------------------------------------------------ partida

const convite = codigoDaUrl();
if (convite) {
  ui.codeInput.value = convite;
  ui.show('menu');
  ui.say(`Convite para a sala ${convite}. Confirme seu nome e entre.`, 'info', 6000);
} else {
  ui.show('menu');
}
