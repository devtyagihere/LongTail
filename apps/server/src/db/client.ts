import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import type { Config } from '../config';

export interface Result<T> {
  rows: T[];
}

export interface Queryable {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<Result<T>>;
}

/** The small surface the app needs, implemented by node-postgres and by PGlite. */
export interface Db extends Queryable {
  kind: 'postgres' | 'pglite';
  exec(sql: string): Promise<void>;
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export async function openDb(config: Config): Promise<Db> {
  return config.databaseUrl ? openPostgres(config) : openPglite(join(config.dataDir, 'db'));
}

async function openPostgres(config: Config): Promise<Db> {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({
    connectionString: config.databaseUrl as string,
    max: 10,
    ssl:
      config.databaseSsl === 'off'
        ? undefined
        : { rejectUnauthorized: config.databaseSsl === 'verify', ca: config.databaseCa ?? undefined },
  });
  // An idle client dropping must not take the process down.
  pool.on('error', (err) => console.error('[db] idle connection error:', err.message));
  await pool.query('SELECT 1');

  return {
    kind: 'postgres',
    async query<T>(text: string, params: unknown[] = []) {
      const res = await pool.query(text, params);
      return { rows: res.rows as T[] };
    },
    async exec(sql) {
      await pool.query(sql);
    },
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const out = await fn({
          async query<T>(text: string, params: unknown[] = []) {
            const res = await client.query(text, params);
            return { rows: res.rows as T[] };
          },
        });
        await client.query('COMMIT');
        return out;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

/** Embedded Postgres for development and tests. `dir` of null keeps it in memory. */
export async function openPglite(dir: string | null): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  const release = dir ? lock(dir) : () => {};
  let lite: InstanceType<typeof PGlite>;
  try {
    lite = dir ? new PGlite(dir) : new PGlite();
    await lite.waitReady;
  } catch (err) {
    release();
    throw err;
  }

  return {
    kind: 'pglite',
    async query<T>(text: string, params: unknown[] = []) {
      const res = await lite.query<T>(text, params as never[]);
      return { rows: res.rows };
    },
    async exec(sql) {
      await lite.exec(sql);
    },
    tx(fn) {
      return lite.transaction(async (t) =>
        fn({
          async query<T>(text: string, params: unknown[] = []) {
            const res = await t.query<T>(text, params as never[]);
            return { rows: res.rows };
          },
        }),
      ) as Promise<Awaited<ReturnType<typeof fn>>>;
    },
    async close() {
      await lite.close();
      release();
    },
  };
}

/** Two processes writing one embedded database would corrupt it, so hold a PID lock. */
function lock(dir: string): () => void {
  mkdirSync(dir, { recursive: true });
  const file = `${dir}.lock`;
  if (existsSync(file)) {
    const pid = Number(readFileSync(file, 'utf8'));
    if (pid && pid !== process.pid && isAlive(pid)) {
      throw new Error(
        `The embedded database at ${dir} is in use by process ${pid}. Stop the running server first, or set DATABASE_URL.`,
      );
    }
    rmSync(file, { force: true });
  }
  const fd = openSync(file, 'wx');
  writeSync(fd, String(process.pid));
  closeSync(fd);
  const release = () => rmSync(file, { force: true });
  process.once('exit', release);
  return release;
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
