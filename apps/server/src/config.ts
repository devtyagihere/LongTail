import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** apps/server, whether running from src/ (tsx) or dist/ (bundle). */
export const SERVER_ROOT = findServerRoot(dirname(fileURLToPath(import.meta.url)));
export const REPO_ROOT = resolve(SERVER_ROOT, '../..');

function findServerRoot(from: string): string {
  let dir = from;
  while (!existsSync(join(dir, 'package.json'))) {
    const parent = dirname(dir);
    if (parent === dir) return resolve(from, '..');
    dir = parent;
  }
  return dir;
}

export interface Config {
  port: number;
  host: string;
  isProduction: boolean;
  /** Allowed browser origins. Empty means any origin (development only). */
  clientOrigins: string[];
  databaseUrl: string | null;
  databaseSsl: 'off' | 'verify' | 'no-verify';
  databaseCa: string | null;
  /** Folder for the embedded database when DATABASE_URL is not set. */
  dataDir: string;
  questionsDir: string;
  sessionSecret: string;
  adminToken: string | null;
  googleClientId: string | null;
  anthropicApiKey: string | null;
  aiModel: string;
  trustProxy: number;
}

export function loadEnvFiles(): void {
  for (const file of [join(SERVER_ROOT, '.env'), join(REPO_ROOT, '.env')]) {
    if (existsSync(file)) process.loadEnvFile(file);
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const isProduction = env.NODE_ENV === 'production';
  const dataDir = resolve(SERVER_ROOT, env.DATA_DIR || '.data');
  const clientOrigins = (env.CLIENT_ORIGIN || '')
    .split(',')
    .map((s) => s.trim().replace(/\/$/, ''))
    .filter(Boolean);

  if (isProduction && clientOrigins.length === 0) {
    throw new Error('CLIENT_ORIGIN is required in production (the URL of the web app).');
  }
  if (isProduction && !env.DATABASE_URL && !env.DATA_DIR) {
    throw new Error(
      'DATABASE_URL is required in production (or set DATA_DIR to a persistent folder to use the embedded database).',
    );
  }

  let sessionSecret = env.SESSION_SECRET || '';
  if (sessionSecret && sessionSecret.length < 16) throw new Error('SESSION_SECRET must be at least 16 characters.');
  if (!sessionSecret) {
    if (isProduction) throw new Error('SESSION_SECRET is required in production.');
    // Development: keep one generated secret so sign-ins survive restarts.
    const file = join(dataDir, 'session-secret');
    mkdirSync(dataDir, { recursive: true });
    if (!existsSync(file)) writeFileSync(file, randomBytes(32).toString('hex'), { mode: 0o600 });
    sessionSecret = readFileSync(file, 'utf8').trim();
  }

  const ssl = (env.DATABASE_SSL || '').toLowerCase();

  return {
    port: Number(env.PORT || 4000),
    host: env.HOST || '0.0.0.0',
    isProduction,
    clientOrigins,
    databaseUrl: env.DATABASE_URL || null,
    databaseSsl: ssl === 'no-verify' ? 'no-verify' : ssl === 'true' || ssl === 'verify' ? 'verify' : 'off',
    databaseCa: env.DATABASE_CA || null,
    dataDir,
    questionsDir: resolve(SERVER_ROOT, env.QUESTIONS_DIR || '../../data/questions'),
    sessionSecret,
    adminToken: env.ADMIN_TOKEN || null,
    googleClientId: env.GOOGLE_CLIENT_ID || null,
    anthropicApiKey: env.ANTHROPIC_API_KEY || null,
    aiModel: env.AI_MODEL || 'claude-opus-5-6',
    trustProxy: Number(env.TRUST_PROXY ?? (isProduction ? 1 : 0)),
  };
}
