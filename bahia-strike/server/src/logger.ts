type Tag = 'ROOM' | 'NETWORK' | 'GAME' | 'SECURITY' | 'SERVER';

const LEVEL = (process.env.LOG_LEVEL ?? 'info').toLowerCase();
const ENABLED = LEVEL !== 'silent';
const VERBOSE = LEVEL === 'debug';

function stamp(): string {
  return new Date().toISOString().slice(11, 23);
}

export const log = {
  info(tag: Tag, message: string, extra?: unknown): void {
    if (!ENABLED) return;
    if (extra !== undefined) console.log(`${stamp()} [${tag}] ${message}`, extra);
    else console.log(`${stamp()} [${tag}] ${message}`);
  },
  debug(tag: Tag, message: string, extra?: unknown): void {
    if (!VERBOSE) return;
    if (extra !== undefined) console.log(`${stamp()} [${tag}:debug] ${message}`, extra);
    else console.log(`${stamp()} [${tag}:debug] ${message}`);
  },
  warn(tag: Tag, message: string, extra?: unknown): void {
    if (!ENABLED) return;
    if (extra !== undefined) console.warn(`${stamp()} [${tag}] ${message}`, extra);
    else console.warn(`${stamp()} [${tag}] ${message}`);
  },
  error(tag: Tag, message: string, extra?: unknown): void {
    if (extra !== undefined) console.error(`${stamp()} [${tag}] ${message}`, extra);
    else console.error(`${stamp()} [${tag}] ${message}`);
  },
};
