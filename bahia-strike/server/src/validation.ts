import { GAME, Button, WEAPON_BY_SLOT, type InputCommand } from '@bahia/shared';

const ALL_BUTTONS =
  Button.FORWARD |
  Button.BACK |
  Button.LEFT |
  Button.RIGHT |
  Button.JUMP |
  Button.SPRINT |
  Button.FIRE |
  Button.RELOAD;

function num(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function normalizeAngle(a: number): number {
  let x = (a + Math.PI) % (Math.PI * 2);
  if (x < 0) x += Math.PI * 2;
  return x - Math.PI;
}

/**
 * Sanitiza um pacote de input vindo da rede.
 *
 * Premissa de seguranca: TUDO aqui e hostil ate prova em contrario. Um cliente
 * modificado pode mandar NaN, string, array gigante, dt de 10 segundos, pitch
 * de 40 radianos, slot de arma 99. Nada disso pode chegar na simulacao.
 */
export function sanitizeCommands(raw: unknown): InputCommand[] {
  if (!Array.isArray(raw)) return [];
  const out: InputCommand[] = [];
  const limit = Math.min(raw.length, GAME.NET.MAX_COMMANDS_PER_PACKET);
  for (let i = 0; i < limit; i++) {
    const c = raw[i] as Record<string, unknown> | null;
    if (!c || typeof c !== 'object') continue;

    const seq = Math.floor(num(c.seq, -1));
    if (seq < 0 || seq > 2 ** 31) continue;

    let dtMs = num(c.dtMs, 0);
    if (dtMs <= 0) continue;
    if (dtMs > GAME.NET.MAX_COMMAND_DT_MS) dtMs = GAME.NET.MAX_COMMAND_DT_MS;
    if (dtMs < GAME.NET.MIN_COMMAND_DT_MS) dtMs = GAME.NET.MIN_COMMAND_DT_MS;

    const buttons = Math.floor(num(c.buttons, 0)) & ALL_BUTTONS;

    const yaw = num(c.yaw, 0);
    const pitch = num(c.pitch, 0);
    if (Math.abs(yaw) > 1000 || Math.abs(pitch) > 1000) continue;

    let weapon = Math.floor(num(c.weapon, 0));
    if (weapon < 0 || weapon >= WEAPON_BY_SLOT.length) weapon = 0;

    out.push({
      seq,
      dtMs,
      buttons,
      // Normaliza yaw e trava pitch: sem isso da para mirar "de cabeca para
      // baixo" e quebrar a matematica de direcao.
      yaw: normalizeAngle(yaw),
      pitch: Math.max(-GAME.CAMERA.PITCH_LIMIT, Math.min(GAME.CAMERA.PITCH_LIMIT, pitch)),
      weapon,
    });
  }
  out.sort((a, b) => a.seq - b.seq);
  return out;
}

/** Caracteres de controle e invisiveis usados para quebrar layout / esconder texto. */
function isDisplayable(code: number): boolean {
  if (code < 0x20) return false;
  if (code >= 0x7f && code <= 0x9f) return false;
  if (code >= 0x200b && code <= 0x200f) return false;
  if (code === 0x2028 || code === 0x2029 || code === 0xfeff) return false;
  return true;
}

export function sanitizeName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let cleaned = '';
  for (const ch of raw) {
    if (isDisplayable(ch.codePointAt(0) ?? 0)) cleaned += ch;
  }
  cleaned = cleaned.trim().slice(0, GAME.ROOM.MAX_NAME_LENGTH);
  return cleaned.length === 0 ? null : cleaned;
}

/**
 * GERACAO usa alfabeto sem caracteres ambiguos (some 0/O e 1/I), porque o
 * codigo e ditado por WhatsApp e lido em voz alta.
 */
export const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
/**
 * VALIDACAO aceita qualquer alfanumerico. Motivo: ser rigoroso na saida e
 * tolerante na entrada. Um codigo como BAH123 (o exemplo da especificacao) tem
 * formato legitimo; se a sala nao existir, o jogador merece ouvir "essa sala
 * nao existe" e nao "codigo invalido", que o faria conferir a digitacao a toa.
 */
const CODE_INPUT_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function sanitizeCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const code = raw.trim().toUpperCase();
  if (code.length !== GAME.ROOM.CODE_PREFIX.length + GAME.ROOM.CODE_DIGITS) return null;
  if (!code.startsWith(GAME.ROOM.CODE_PREFIX)) return null;
  for (const ch of code.slice(GAME.ROOM.CODE_PREFIX.length)) {
    if (!CODE_INPUT_ALPHABET.includes(ch)) return null;
  }
  return code;
}

export function sanitizeToken(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  if (raw.length < 16 || raw.length > 64) return null;
  for (const ch of raw) {
    if (!'0123456789abcdefABCDEF'.includes(ch)) return null;
  }
  return raw;
}
