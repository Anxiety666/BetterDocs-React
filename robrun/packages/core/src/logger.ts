/** Journalisation JSON minimale. Les champs sensibles sont masqués par construction. */
type Level = 'debug' | 'info' | 'warn' | 'error';
const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const SENSITIVE_KEY = /(token|secret|password|authorization|cookie|code)$/i;

function redact(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || typeof value !== 'object') return value;
  if (value instanceof Error) return { name: value.name, message: value.message };
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, SENSITIVE_KEY.test(k) ? '[masqué]' : redact(v, depth + 1)]),
  );
}

export interface Logger {
  debug(msg: string, ctx?: Record<string, unknown>): void;
  info(msg: string, ctx?: Record<string, unknown>): void;
  warn(msg: string, ctx?: Record<string, unknown>): void;
  error(msg: string, ctx?: Record<string, unknown>): void;
}

export function createLogger(scope: string, minLevel: Level = process.env.LOG_LEVEL === 'debug' ? 'debug' : 'info'): Logger {
  const emit = (level: Level, msg: string, ctx?: Record<string, unknown>) => {
    if (ORDER[level] < ORDER[minLevel] || process.env.NODE_ENV === 'test') return;
    const line = JSON.stringify({ t: new Date().toISOString(), level, scope, msg, ...(ctx ? (redact(ctx) as object) : {}) });
    // Sortie standard (journaux de conteneur) : erreurs et avertissements sur stderr, le reste sur stdout.
    (level === 'error' || level === 'warn' ? process.stderr : process.stdout).write(`${line}\n`);
  };
  return {
    debug: (m, c) => emit('debug', m, c),
    info: (m, c) => emit('info', m, c),
    warn: (m, c) => emit('warn', m, c),
    error: (m, c) => emit('error', m, c),
  };
}
