import { randomUUID } from 'node:crypto';
import type { CategorySlug, GameFormat, GameMode, MatchDetail, MatchSummary, StandingView, TierId } from '@longtail/shared';
import type { Db, Queryable } from '../db/client';
import type { FinishedMatch, RecordOutcome } from '../game/types';
import { awardAchievements } from './achievements';

/** Inserts many rows with one statement. */
async function insertRows(db: Queryable, table: string, columns: string[], rows: unknown[][]): Promise<void> {
  if (rows.length === 0) return;
  const params: unknown[] = [];
  const tuples = rows.map((row) => `(${row.map((value) => `$${params.push(value)}`).join(', ')})`);
  await db.query(`INSERT INTO ${table} (${columns.join(', ')}) VALUES ${tuples.join(', ')} ON CONFLICT DO NOTHING`, params);
}

export async function recordMatch(db: Db, match: FinishedMatch): Promise<RecordOutcome> {
  const matchId = randomUUID();
  return db.tx(async (tx) => {
    const personalBests = new Set<string>();
    if (match.ranked) {
      for (const p of match.players) {
        const { rows } = await tx.query<{ best: number | null }>(
          `SELECT max(mp.score)::int AS best FROM match_players mp JOIN matches m ON m.id = mp.match_id
            WHERE mp.user_id = $1 AND m.ranked`,
          [p.userId],
        );
        const best = rows[0]?.best;
        if (best !== null && best !== undefined && p.score > best) personalBests.add(p.userId);
      }
    }

    await tx.query(
      `INSERT INTO matches (id, mode, format, room_code, settings, ranked, player_count, rounds, started_at)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9)`,
      [
        matchId,
        match.mode,
        match.format,
        match.roomCode,
        JSON.stringify(match.settings),
        match.ranked,
        match.players.length,
        match.rounds.length,
        new Date(match.startedAt).toISOString(),
      ],
    );
    await insertRows(
      tx,
      'match_players',
      ['match_id', 'user_id', 'score', 'placement', 'answered', 'total_time_ms', 'best_tier', 'best_answer', 'clashes', 'best_streak'],
      match.players.map((p) => [
        matchId, p.userId, p.score, p.rank, p.answered, p.totalTimeMs, p.bestTier, p.bestAnswer, p.clashes, p.bestStreak,
      ]),
    );
    await insertRows(
      tx,
      'match_rounds',
      ['match_id', 'round', 'question_id', 'prompt', 'category'],
      match.rounds.map((r) => [matchId, r.round, r.questionId, r.prompt, r.category]),
    );
    const players = new Set(match.players.map((p) => p.userId));
    await insertRows(
      tx,
      'match_answers',
      ['match_id', 'round', 'user_id', 'answer', 'tier', 'points', 'time_ms'],
      match.answers
        .filter((a) => players.has(a.userId))
        .map((a) => [matchId, a.round, a.userId, a.answer, a.tier, a.points, a.timeMs]),
    );
    for (const q of match.questionStats) {
      await tx.query(
        'UPDATE questions SET times_asked = times_asked + $2, times_answered = times_answered + $3 WHERE id = $1',
        [q.questionId, q.asked, q.answered],
      );
    }
    const unlocked = await awardAchievements(tx, match, matchId);
    return { matchId, unlocked, personalBests };
  });
}

/** Question ids these players met in recent games, newest first. */
export async function recentQuestionIds(db: Queryable, userIds: string[]): Promise<string[]> {
  if (userIds.length === 0) return [];
  const params = userIds.map((_, i) => `$${i + 1}`).join(', ');
  const { rows } = await db.query<{ question_id: string }>(
    `SELECT r.question_id FROM match_rounds r
       JOIN matches m ON m.id = r.match_id
       JOIN match_players p ON p.match_id = m.id
      WHERE p.user_id IN (${params}) AND m.finished_at > now() - interval '2 days'
      ORDER BY m.finished_at DESC
      LIMIT 250`,
    userIds,
  );
  return rows.map((r) => r.question_id);
}

interface SummaryRow {
  id: string;
  mode: GameMode;
  format: GameFormat;
  finished_at: Date | string;
  rounds: number;
  player_count: number;
  score: number;
  placement: number;
  winner_name: string | null;
}

const SUMMARY_SQL = `
  SELECT m.id, m.mode, m.format, m.finished_at, m.rounds, m.player_count, me.score, me.placement,
         (SELECT u.name FROM match_players w JOIN users u ON u.id = w.user_id
           WHERE w.match_id = m.id AND w.placement = 1 AND m.player_count > 1 LIMIT 1) AS winner_name
    FROM match_players me JOIN matches m ON m.id = me.match_id
   WHERE me.user_id = $1`;

const toSummary = (r: SummaryRow): MatchSummary => ({
  id: r.id,
  mode: r.mode,
  format: r.format,
  finishedAt: new Date(r.finished_at).toISOString(),
  rounds: r.rounds,
  players: r.player_count,
  score: r.score,
  rank: r.placement,
  winnerName: r.winner_name,
});

export async function listMatches(db: Queryable, userId: string, limit = 50): Promise<MatchSummary[]> {
  const { rows } = await db.query<SummaryRow>(`${SUMMARY_SQL} ORDER BY m.finished_at DESC LIMIT $2`, [userId, limit]);
  return rows.map(toSummary);
}

export async function getMatch(db: Queryable, userId: string, matchId: string): Promise<MatchDetail | null> {
  const { rows } = await db.query<SummaryRow>(`${SUMMARY_SQL} AND m.id = $2`, [userId, matchId]);
  if (!rows[0]) return null;

  const { rows: standings } = await db.query<StandingView>(
    `SELECT p.user_id AS "playerId", u.name, u.avatar, p.placement AS rank, p.score, p.answered,
            p.best_tier AS "bestTier", p.best_answer AS "bestAnswer", p.total_time_ms AS "totalTimeMs",
            p.clashes, NULL::int AS lives
       FROM match_players p JOIN users u ON u.id = p.user_id
      WHERE p.match_id = $1 ORDER BY p.placement, u.name`,
    [matchId],
  );
  const { rows: answers } = await db.query<{
    round: number;
    question_id: string;
    prompt: string;
    category: CategorySlug;
    answer: string | null;
    tier: TierId | null;
    points: number | null;
  }>(
    `SELECT r.round, r.question_id, r.prompt, r.category, a.answer, a.tier, a.points
       FROM match_rounds r
       LEFT JOIN match_answers a ON a.match_id = r.match_id AND a.round = r.round AND a.user_id = $2
      WHERE r.match_id = $1 ORDER BY r.round`,
    [matchId, userId],
  );
  return {
    ...toSummary(rows[0]),
    standings,
    answers: answers.map((a) => ({
      round: a.round,
      questionId: a.question_id,
      prompt: a.prompt,
      category: a.category,
      answer: a.answer,
      tier: a.tier,
      points: a.points ?? 0,
    })),
  };
}
