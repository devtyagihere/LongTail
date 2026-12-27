import { ACHIEVEMENTS, CATEGORIES, type AchievementView } from '@longtail/shared';
import type { Queryable } from '../db/client';
import type { FinishedMatch } from '../game/types';
import { dailyStreaks, dayKey } from './daily';

/** Awards anything the finished match earns. Returns the newly unlocked ids per player. */
export async function awardAchievements(
  db: Queryable,
  match: FinishedMatch,
  matchId: string,
): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const multiplayer = (match.mode === 'private' || match.mode === 'public') && match.players.length > 1;

  for (const p of match.players) {
    const answers = match.answers.filter((a) => a.userId === p.userId);
    const longtails = answers.filter((a) => a.tier === 6).length;
    const won = match.winnerIds.includes(p.userId);
    const rounds = match.format === 'rounds';
    const earned: string[] = ['first-game'];

    if (longtails >= 1) earned.push('longtail');
    if (longtails >= 3) earned.push('hat-trick');
    if (rounds && match.rounds.length >= 7 && p.answered === match.rounds.length) earned.push('clean-sheet');
    if (rounds && p.bestStreak >= 7) earned.push('on-a-roll');
    if (match.ranked && p.score >= 500) earned.push('five-hundred');
    if (rounds && answers.some((a) => (a.tier ?? 0) >= 4 && a.timeMs !== null && a.timeMs <= 5000)) earned.push('quick-draw');
    if (multiplayer && match.players.length >= 4) earned.push('full-house');
    if (multiplayer && won) {
      earned.push('winner');
      if (match.format === 'fuse') earned.push('survivor');
      if (rounds && match.settings.clash && p.clashes === 0) earned.push('one-of-one');
      const { rows } = await db.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM match_players mp JOIN matches m ON m.id = mp.match_id
          WHERE mp.user_id = $1 AND mp.placement = 1 AND mp.score > 0 AND m.player_count > 1
            AND m.mode IN ('private', 'public')`,
        [p.userId],
      );
      if (rows[0]!.n >= 5) earned.push('five-wins');
    }
    if (match.mode === 'daily') {
      const streak = await dailyStreaks(db, p.userId, dayKey());
      if (streak.current >= 3) earned.push('daily-3');
      if (streak.current >= 7) earned.push('daily-7');
    }
    const { rows: covered } = await db.query<{ n: number }>(
      `SELECT count(DISTINCT r.category)::int AS n FROM match_answers a
         JOIN match_rounds r ON r.match_id = a.match_id AND r.round = a.round
        WHERE a.user_id = $1 AND a.answer IS NOT NULL`,
      [p.userId],
    );
    if (covered[0]!.n >= CATEGORIES.length) earned.push('all-rounder');

    const params: unknown[] = [p.userId, matchId];
    const tuples = earned.map((id) => {
      params.push(id);
      return `($1, $${params.length}, $2)`;
    });
    const { rows } = await db.query<{ achievement_id: string }>(
      `INSERT INTO user_achievements (user_id, achievement_id, match_id) VALUES ${tuples.join(', ')}
       ON CONFLICT DO NOTHING RETURNING achievement_id`,
      params,
    );
    out.set(p.userId, rows.map((r) => r.achievement_id));
  }
  return out;
}

export async function listAchievements(db: Queryable, userId: string): Promise<AchievementView[]> {
  const { rows } = await db.query<{ achievement_id: string; earned_at: Date | string }>(
    'SELECT achievement_id, earned_at FROM user_achievements WHERE user_id = $1',
    [userId],
  );
  const earned = new Map(rows.map((r) => [r.achievement_id, new Date(r.earned_at).toISOString()]));
  return ACHIEVEMENTS.map((a) => ({ ...a, earnedAt: earned.get(a.id) ?? null }));
}
