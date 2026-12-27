import { createServer } from 'node:http';
import { createApp } from './app';
import { googleVerifier, type GoogleVerifier } from './auth/google';
import { createTokens } from './auth/tokens';
import type { Config } from './config';
import { openDb, type Db } from './db/client';
import { migrate } from './db/migrate';
import { openDaily } from './game/dailyService';
import { RoomManager } from './game/manager';
import { SeenTracker } from './game/seen';
import { QuestionBank } from './questions/bank';
import { checkBank, readBankFiles } from './questions/files';
import { recentQuestionIds, recordMatch } from './repositories/matches';
import { loadPublished, seedCore } from './repositories/questions';
import { attachRealtime } from './realtime';
import { createGenerator, type QuestionGenerator } from './services/generator';

export interface Overrides {
  db?: Db;
  google?: GoogleVerifier | null;
  generator?: QuestionGenerator | null;
  quiet?: boolean;
}

/** Wires everything together without listening, so tests can run a real server. */
export async function buildServer(config: Config, overrides: Overrides = {}) {
  const db = overrides.db ?? (await openDb(config));
  await migrate(db);

  const core = readBankFiles(config.questionsDir);
  const problems = [...core.errors, ...checkBank(core.questions)];
  if (problems.length > 0) console.warn(`[questions] ${problems.length} problem(s), first: ${problems[0]}`);
  const seeded = await seedCore(db, core.questions);
  const bank = new QuestionBank(await loadPublished(db));
  if (!overrides.quiet) {
    console.log(`[questions] ${bank.size} published${seeded.inserted ? ` (${seeded.inserted} newly seeded)` : ''}`);
  }

  const allowOrigin = (origin: string | undefined) =>
    // No Origin header: not a browser page (health checks, scripts).
    origin === undefined || config.clientOrigins.length === 0 || config.clientOrigins.includes(origin);

  const tokens = createTokens(config.sessionSecret);
  const google =
    overrides.google !== undefined ? overrides.google : config.googleClientId ? googleVerifier(config.googleClientId) : null;
  const generator =
    overrides.generator !== undefined
      ? overrides.generator
      : config.anthropicApiKey
        ? createGenerator({ apiKey: config.anthropicApiKey, model: config.aiModel })
        : null;

  let emit: (socketId: string, event: string, payload: unknown) => void = () => {};
  const manager = new RoomManager({
    bank,
    seen: new SeenTracker(),
    send: (socketId, event, payload) => emit(socketId, event, payload),
    record: (match) => recordMatch(db, match),
    recentQuestionIds: (ids) => recentQuestionIds(db, ids),
    openDaily: (userId) => openDaily(db, bank, config.sessionSecret, userId),
  });

  const app = createApp({ config, db, bank, tokens, manager, google, generator, allowOrigin });
  const http = createServer(app);
  const io = attachRealtime(http, { db, tokens, manager, allowOrigin });
  emit = (socketId, event, payload) => {
    io.to(socketId).emit(event, payload);
  };

  return {
    app,
    http,
    io,
    db,
    bank,
    manager,
    tokens,
    async close() {
      manager.shutdown();
      // Closes the HTTP server too.
      await new Promise<void>((resolve) => void io.close(() => resolve()));
      await db.close();
    },
  };
}
