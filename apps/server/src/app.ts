import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import type { GoogleVerifier } from './auth/google';
import type { Tokens } from './auth/tokens';
import type { Config } from './config';
import type { Db } from './db/client';
import type { RoomManager } from './game/manager';
import type { QuestionBank } from './questions/bank';
import { adminRoutes } from './routes/admin';
import { authRoutes } from './routes/auth';
import { HttpError, limiter, userMiddleware } from './routes/middleware';
import { playerRoutes } from './routes/player';
import type { QuestionGenerator } from './services/generator';

export interface AppDeps {
  config: Config;
  db: Db;
  bank: QuestionBank;
  tokens: Tokens;
  manager: RoomManager;
  google: GoogleVerifier | null;
  generator: QuestionGenerator | null;
  allowOrigin: (origin: string | undefined) => boolean;
}

export function createApp(deps: AppDeps) {
  const { config, db, bank, tokens, manager } = deps;
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', config.trustProxy);
  // This is a JSON API used from another origin, so resources must be readable cross-origin.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: (origin, done) => done(null, deps.allowOrigin(origin)), maxAge: 600 }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, database: db.kind, questions: bank.size, rooms: manager.roomCount });
  });

  const users = userMiddleware(db, tokens);
  app.use('/api/admin', adminRoutes({ db, bank, adminToken: config.adminToken, generator: deps.generator }));
  app.use(express.json({ limit: '32kb' }));
  app.use('/api', limiter(900, 5));
  app.use('/api', authRoutes({ db, tokens, users, manager, google: deps.google }));
  app.use('/api', playerRoutes({ db, users, manager, bank, googleClientId: config.googleClientId }));

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    // Body parser errors carry their own status (bad JSON, payload too large).
    const status = (err as { status?: number }).status;
    if (status && status >= 400 && status < 500) return res.status(status).json({ error: (err as Error).message });
    console.error('[http]', err);
    res.status(500).json({ error: 'Something went wrong on our side.' });
  });
  return app;
}
