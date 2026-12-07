import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const PROJECT_ROOT = path.resolve(__dirname, '..');

/**
 * Loads key=value pairs from a local .env file without mutating existing process.env overrides.
 */
function loadDotEnv(envPath) {
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadDotEnv(path.join(PROJECT_ROOT, '.env'));

function parseIntBounded(raw, fallback, min, max) {
  const parsed = Number.parseInt(raw ?? '', 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

function parseAllowedRoots(raw) {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => path.resolve(entry));
}

export function loadConfig(overrides = {}) {
  const dbRaw = overrides.dbPath ?? process.env.STRATA_DB_PATH ?? './data/strata.db';
  const dbPath = dbRaw === ':memory:' ? ':memory:' : path.resolve(PROJECT_ROOT, dbRaw);

  return Object.freeze({
    projectRoot: PROJECT_ROOT,
    publicDir: path.join(PROJECT_ROOT, 'public'),
    samplesDir: path.join(PROJECT_ROOT, 'samples'),
    port: overrides.port ?? parseIntBounded(process.env.STRATA_PORT, 4310, 0, 65535),
    host: overrides.host ?? (process.env.STRATA_HOST || '127.0.0.1'),
    dbPath,
    maxFiles: overrides.maxFiles ?? parseIntBounded(process.env.STRATA_MAX_FILES, 2500, 10, 20000),
    maxFileSizeBytes:
      (overrides.maxFileSizeKb ?? parseIntBounded(process.env.STRATA_MAX_FILE_SIZE_KB, 512, 16, 4096)) * 1024,
    allowedRoots: overrides.allowedRoots ?? parseAllowedRoots(process.env.STRATA_ALLOWED_ROOTS),
    logLevel: overrides.logLevel ?? (process.env.STRATA_LOG_LEVEL || 'info').toLowerCase()
  });
}
