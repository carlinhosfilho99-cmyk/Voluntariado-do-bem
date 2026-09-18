export type Quality = 'baixa' | 'media' | 'alta';

export interface Settings {
  name: string;
  sensitivity: number;
  quality: Quality;
  volume: number;
  debug: boolean;
}

const KEY = 'bahia-strike:settings';

const DEFAULTS: Settings = {
  name: '',
  sensitivity: 1,
  quality: 'media',
  volume: 0.6,
  debug: false,
};

function coerce(raw: unknown): Settings {
  const s = (raw ?? {}) as Partial<Settings>;
  const quality: Quality =
    s.quality === 'baixa' || s.quality === 'alta' || s.quality === 'media' ? s.quality : 'media';
  return {
    name: typeof s.name === 'string' ? s.name.slice(0, 16) : '',
    sensitivity:
      typeof s.sensitivity === 'number' && Number.isFinite(s.sensitivity)
        ? Math.min(4, Math.max(0.1, s.sensitivity))
        : 1,
    quality,
    volume:
      typeof s.volume === 'number' && Number.isFinite(s.volume)
        ? Math.min(1, Math.max(0, s.volume))
        : 0.6,
    debug: s.debug === true,
  };
}

/** localStorage pode lancar (modo privado, cookies bloqueados) - nunca deixar quebrar o jogo. */
export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? coerce(JSON.parse(raw)) : { ...DEFAULTS };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* sem persistencia: o jogo continua, so nao lembra as preferencias */
  }
}

/** Token de sessao para reconectar depois de um F5. */
export function loadToken(code: string): string | null {
  try {
    return sessionStorage.getItem(`bahia-strike:token:${code}`);
  } catch {
    return null;
  }
}

export function saveToken(code: string, token: string): void {
  try {
    sessionStorage.setItem(`bahia-strike:token:${code}`, token);
  } catch {
    /* ignorado */
  }
}

export function clearToken(code: string): void {
  try {
    sessionStorage.removeItem(`bahia-strike:token:${code}`);
  } catch {
    /* ignorado */
  }
}
