const LEVEL_PRIORITY = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40
};

export function createLogger(level = 'info') {
  const threshold = LEVEL_PRIORITY[level] ?? LEVEL_PRIORITY.info;

  function emit(kind, message, meta) {
    if ((LEVEL_PRIORITY[kind] ?? 20) < threshold) return;
    const stamp = new Date().toISOString();
    const suffix = meta !== undefined ? ` ${JSON.stringify(meta)}` : '';
    const line = `[${stamp}] [${kind.toUpperCase()}] ${message}${suffix}`;
    if (kind === 'error') {
      console.error(line);
    } else if (kind === 'warn') {
      console.warn(line);
    } else {
      console.log(line);
    }
  }

  return {
    debug: (msg, meta) => emit('debug', msg, meta),
    info: (msg, meta) => emit('info', msg, meta),
    warn: (msg, meta) => emit('warn', msg, meta),
    error: (msg, meta) => emit('error', msg, meta)
  };
}
