import type { Question } from '@longtail/shared';
import type { Queryable } from '../db/client';
import type { DailyRound, DailyStanding } from '../game/types';

export const DAILY_ROUNDS = 7;
const LAUNCH_DAY = '2026-12-01';
const DAY_MS = 86_400_000;

/** Days are UTC, so everyone in the world gets the same challenge at the same moment. */
export const dayKey = (date = new Date()): string => date.toISOString().slice(0, 10);
export const dailyNumber = (day: string): number =>
  Math.max(1, Math.round((Date.parse(day) - Date.parse(LAUNCH_DAY)) / DAY_MS) + 1);
export const resetsAt = (day: string): number => Date.parse(day) + DAY_MS;
const previousDay = (day: string): string => dayKey(new Date(Date.parse(day) - DAY_MS));

/** Returns the day's questions, creating them on first request. */
export async function getChallenge(
  db: Queryable,
  day: string,
  pick: (recentlyUsed: Set<string>) => Question[],
): Promise<Question[]> {
  const read = async () => {
    const { rows } = await db.query<{ questions: Question[] }>('SELECT questions FROM daily_challenges WHERE day = $1', [day]);
    return rows[0]?.questions;
  };
  const existing = await read();
  if (existing) return existing;

  const { rows } = await db.query<{ questions: Question[] }>(
    'SELECT questions FROM daily_challenges WHERE day < $1 ORDER BY day DESC LIMIT 60',
    [day],
  );
  const recent = new Set(rows.flatMap((r) => r.questions.map((q) => q.id)));
  await db.query('INSERT INTO daily_challenges (day, questions) VALUES ($1, $2::jsonb) ON CONFLICT (day) DO NOTHING', [
    day,
    JSON.stringify(pick(recent)),
  ]);
  // Read back: if two requests raced, both see the row that won.
  return (await read()) ?? [];
}

export interface DailyEntry {
  rounds: DailyRound[];
  score: number;
  completed: boolean;
}

export async function getEntry(db: Queryable, day: string, userId: string): Promise<DailyEntry | null> {
  const { rows } = await db.query<{ rounds: DailyRound[]; score: number; completed: boolean }>(
    `SELECT rounds, score, completed_at IS NOT NULL AS completed FROM daily_entries WHERE day = $1 AND user_id = $2`,
    [day, userId],
  );
  return rows[0] ?? null;
}

export async function saveEntry(
  db: Queryable,
  day: string,
  userId: string,
  rounds: DailyRound[],
  completed: boolean,
): Promise<void> {
  const score = rounds.reduce((sum, r) => sum + r.points, 0);
  const time = rounds.reduce((sum, r) => sum + (r.timeMs ?? 0), 0);
  await db.query(
    `INSERT INTO daily_entries (day, user_id, rounds, score, total_time_ms, completed_at)
     VALUES ($1, $2, $3::jsonb, $4, $5, CASE WHEN $6 THEN now() END)
     ON CONFLICT (day, user_id) DO UPDATE SET rounds = excluded.rounds, score = excluded.score,
       total_time_ms = excluded.total_time_ms,
       completed_at = COALESCE(daily_entries.completed_at, excluded.completed_at)`,
    [day, userId, JSON.stringify(rounds), score, time, completed],
  );
}

export async function countFinishers(db: Queryable, day: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM daily_entries WHERE day = $1 AND completed_at IS NOT NULL',
    [day],
  );
  return rows[0]!.n;
}

export async function standing(db: Queryable, day: string, userId: string): Promise<DailyStanding> {
  const { rows } = await db.query<{ players: number; rank: number; beaten: number }>(
    `WITH done AS (SELECT user_id, score, total_time_ms FROM daily_entries WHERE day = $1 AND completed_at IS NOT NULL),
          me AS (SELECT score, total_time_ms FROM done WHERE user_id = $2)
     SELECT (SELECT count(*)::int FROM done) AS players,
            (SELECT count(*)::int + 1 FROM done, me
              WHERE done.score > me.score OR (done.score = me.score AND done.total_time_ms < me.total_time_ms)) AS rank,
            (SELECT count(*)::int FROM done, me WHERE done.score < me.score) AS beaten`,
    [day, userId],
  );
  return { date: day, number: dailyNumber(day), ...rows[0]! };
}

export async function dailyStreaks(db: Queryable, userId: string, today: string): Promise<{ current: number; longest: number }> {
  const { rows } = await db.query<{ day: string }>(
    'SELECT day::text AS day FROM daily_entries WHERE user_id = $1 AND completed_at IS NOT NULL ORDER BY day DESC',
    [userId],
  );
  const days = rows.map((r) => r.day);
  let longest = 0;
  let run = 0;
  days.forEach((day, i) => {
    run = i > 0 && previousDay(days[i - 1]!) === day ? run + 1 : 1;
    longest = Math.max(longest, run);
  });
  // The streak survives until a whole day is missed.
  let current = 0;
  if (days[0] === today || days[0] === previousDay(today)) {
    current = 1;
    while (days[current] === previousDay(days[current - 1]!)) current += 1;
  }
  return { current, longest };
}
