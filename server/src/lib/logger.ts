type LogMeta = Record<string, unknown>;

function write(level: 'info' | 'warn' | 'error', message: string, meta?: LogMeta): void {
  const entry = {
    time: new Date().toISOString(),
    level,
    message,
    ...(meta ?? {})
  };

  const output = level === 'error' ? console.error : console.log;
  output(JSON.stringify(entry));
}

/** Minimal structured logger. Never pass secrets, tokens or raw credentials here. */
export const logger = {
  info: (message: string, meta?: LogMeta) => write('info', message, meta),
  warn: (message: string, meta?: LogMeta) => write('warn', message, meta),
  error: (message: string, meta?: LogMeta) => write('error', message, meta)
};
