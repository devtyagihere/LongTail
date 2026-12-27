import type {
  Avatar,
  CategorySlug,
  LeaderboardBoard,
  LeaderboardEntry,
  LeaderboardPeriod,
  LeaderboardResponse,
  StatsResponse,
  TierId,
} from '@longtail/shared';
import type { Queryable } from '../db/client';
import { dailyStreaks, dayKey } from './daily';

export async function statsFor(db: Queryable, userId: string): Promise<StatsResponse> {
  const totals = await db.query<{
    games: number;
    multiplayer: number;
    wins: number;
    average: number | null;
    best: number | null;
    total: number | null;
    streak: number | null;
  }>(
    `SELECT count(*)::int AS games,
            count(*) FILTER (WHERE m.player_count > 1 AND m.mode IN ('private', 'public'))::int AS multiplayer,
            count(*) FILTER (WHERE m.player_count > 1 AND m.mode IN ('private', 'public')
                             AND p.placement = 1 AND p.score > 0)::int AS wins,
            (avg(p.score) FILTER (WHERE m.format = 'rounds'))::float AS average,
            (max(p.score) FILTER (WHERE m.ranked))::int AS best,
            sum(p.score)::int AS total,
            max(p.best_streak)::int AS streak
       FROM match_players p JOIN matches m ON m.id = p.match_id
      WHERE p.user_id = $1`,
    [userId],
  );
  const answers = await db.query<{ asked: number; answered: number; time: number | null }>(
    `SELECT count(*)::int AS asked, count(answer)::int AS answered, (avg(time_ms) FILTER (WHERE answer IS NOT NULL))::float AS time
       FROM match_answers WHERE user_id = $1`,
    [userId],
  );
  const tiers = await db.query<{ tier: TierId; n: number }>(
    'SELECT tier, count(*)::int AS n FROM match_answers WHERE user_id = $1 AND tier IS NOT NULL GROUP BY tier',
    [userId],
  );
  const categories = await db.query<{ slug: CategorySlug; rounds: number; points: number; rate: number }>(
    `SELECT r.category AS slug, count(*)::int AS rounds, avg(a.points)::float AS points,
            (count(a.answer)::float / count(*)) AS rate
       FROM match_answers a JOIN match_rounds r ON r.match_id = a.match_id AND r.round = a.round
      WHERE a.user_id = $1 GROUP BY r.category ORDER BY points DESC`,
    [userId],
  );
  const streaks = await dailyStreaks(db, userId, dayKey());

  const t = totals.rows[0]!;
  const a = answers.rows[0]!;
  const tierCounts: Record<TierId, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  for (const row of tiers.rows) tierCounts[row.tier] = row.n;

  return {
    games: t.games,
    multiplayerGames: t.multiplayer,
    wins: t.wins,
    averageScore: Math.round(t.average ?? 0),
    bestScore: t.best ?? 0,
    totalPoints: t.total ?? 0,
    answerRate: a.asked > 0 ? a.answered / a.asked : 0,
    averageTimeMs: Math.round(a.time ?? 0),
    bestStreak: t.streak ?? 0,
    dailyStreak: streaks.current,
    longestDailyStreak: streaks.longest,
    tierCounts,
    categories: categories.rows.map((c) => ({
      slug: c.slug,
      rounds: c.rounds,
      averagePoints: Math.round(c.points),
      answerRate: c.rate,
    })),
  };
}

interface BoardRow {
  user_id: string;
  name: string;
  avatar: Avatar;
  value: number;
  games: number;
  rank: number;
}

export async function leaderboard(
  db: Queryable,
  board: LeaderboardBoard,
  period: LeaderboardPeriod,
  userId: string | null,
): Promise<LeaderboardResponse> {
  const since = period === 'week' ? new Date(Date.now() - 7 * 86_400_000).toISOString() : null;
  let aggregate: string;
  let params: unknown[];
  let order = 'value DESC';

  if (board === 'daily') {
    aggregate = `SELECT user_id, score AS value, 1 AS games, total_time_ms AS tiebreak FROM daily_entries
                  WHERE day = $1 AND completed_at IS NOT NULL`;
    params = [dayKey(), userId];
    order = 'value DESC, tiebreak ASC';
  } else {
    const window = '($1::timestamptz IS NULL OR m.finished_at >= $1::timestamptz)';
    const base = 'FROM match_players p JOIN matches m ON m.id = p.match_id';
    aggregate =
      board === 'best'
        ? `SELECT p.user_id, max(p.score)::int AS value, count(*)::int AS games ${base}
            WHERE m.ranked AND ${window} GROUP BY p.user_id`
        : board === 'total'
          ? `SELECT p.user_id, sum(p.score)::int AS value, count(*)::int AS games ${base}
              WHERE ${window} GROUP BY p.user_id`
          : `SELECT p.user_id, count(*) FILTER (WHERE p.placement = 1 AND p.score > 0)::int AS value, count(*)::int AS games ${base}
              WHERE m.player_count > 1 AND m.mode IN ('private', 'public') AND ${window} GROUP BY p.user_id`;
    params = [since, userId];
  }

  const { rows } = await db.query<BoardRow>(
    `WITH totals AS (${aggregate}),
          ranked AS (
            SELECT t.user_id, t.value, t.games, u.name, u.avatar,
                   rank() OVER (ORDER BY ${order})::int AS rank
              FROM totals t JOIN users u ON u.id = t.user_id
             WHERE t.value > 0
          )
     SELECT * FROM ranked WHERE rank <= 50 OR user_id = $2::uuid ORDER BY rank, name LIMIT 100`,
    params,
  );

  const toEntry = (r: BoardRow): LeaderboardEntry => ({
    rank: r.rank,
    userId: r.user_id,
    name: r.name,
    avatar: r.avatar,
    value: r.value,
    games: r.games,
  });
  const mine = rows.find((r) => r.user_id === userId);
  return { board, period, entries: rows.filter((r) => r.rank <= 50).map(toEntry), you: mine ? toEntry(mine) : null };
}
