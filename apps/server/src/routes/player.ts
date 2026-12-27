import { reportSchema, type AppConfig, type DailyStatus } from '@longtail/shared';
import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db/client';
import type { RoomManager } from '../game/manager';
import type { QuestionBank } from '../questions/bank';
import { listAchievements } from '../repositories/achievements';
import { countFinishers, DAILY_ROUNDS, dailyNumber, dailyStreaks, dayKey, getEntry, resetsAt } from '../repositories/daily';
import { getMatch, listMatches } from '../repositories/matches';
import { createReport } from '../repositories/reports';
import { leaderboard, statsFor } from '../repositories/stats';
import { HttpError, limiter, read, type UserMiddleware } from './middleware';

const boardSchema = z.object({
  board: z.enum(['best', 'total', 'wins', 'daily']).default('best'),
  period: z.enum(['all', 'week']).default('all'),
});
const uuid = z.uuid();

export function playerRoutes(deps: {
  db: Db;
  users: UserMiddleware;
  manager: RoomManager;
  bank: QuestionBank;
  googleClientId: string | null;
}): Router {
  const { db, users, manager, bank } = deps;
  const router = Router();

  router.get('/config', (_req, res) => {
    const out: AppConfig = {
      googleClientId: deps.googleClientId,
      questionCount: bank.size,
      categoryCounts: bank.categoryCounts(),
    };
    res.json(out);
  });

  router.get('/rooms/public', (_req, res) => {
    res.json(manager.listPublic());
  });

  router.get('/leaderboard', users.optional, async (req, res) => {
    const { board, period } = read(boardSchema, req.query);
    res.json(await leaderboard(db, board, period, res.locals.user?.id ?? null));
  });

  router.get('/daily', users.required, async (_req, res) => {
    const day = dayKey();
    const userId = res.locals.user.id as string;
    const [entry, players, streak] = await Promise.all([
      getEntry(db, day, userId),
      countFinishers(db, day),
      dailyStreaks(db, userId, day),
    ]);
    const done = entry?.rounds.filter((r) => r.done) ?? [];
    const out: DailyStatus = {
      date: day,
      number: dailyNumber(day),
      state: entry?.completed ? 'done' : entry && entry.rounds.length > 0 ? 'in-progress' : 'new',
      score: entry ? entry.score : null,
      roundsPlayed: done.length,
      totalRounds: DAILY_ROUNDS,
      resetsAt: resetsAt(day),
      players,
      streak: streak.current,
      marks: done.map((r) => r.tier ?? 0),
    };
    res.json(out);
  });

  router.get('/history', users.required, async (_req, res) => {
    res.json(await listMatches(db, res.locals.user.id));
  });

  router.get('/history/:id', users.required, async (req, res) => {
    const id = uuid.safeParse(req.params.id);
    const match = id.success ? await getMatch(db, res.locals.user.id, id.data) : null;
    if (!match) throw new HttpError(404, 'That game is not in your history.');
    res.json(match);
  });

  router.get('/stats', users.required, async (_req, res) => {
    res.json(await statsFor(db, res.locals.user.id));
  });

  router.get('/achievements', users.required, async (_req, res) => {
    res.json(await listAchievements(db, res.locals.user.id));
  });

  router.post('/reports', limiter(30, 10), users.required, async (req, res) => {
    const input = read(reportSchema, req.body);
    if (!bank.get(input.questionId)) throw new HttpError(404, 'That question no longer exists.');
    const result = await createReport(db, res.locals.user.id, input);
    res.status(result === 'created' ? 201 : 200).json({ result });
  });

  return router;
}
