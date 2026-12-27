import { streakBonus, tierById, type TierId } from '@longtail/shared';

export interface ScoredAnswer {
  base: number;
  streakBonus: number;
  /** Consecutive answered rounds including this one. */
  streak: number;
}

export function scoreAnswer(tier: TierId, previousStreak: number, streakEnabled: boolean): ScoredAnswer {
  const streak = previousStreak + 1;
  return { base: tierById(tier).points, streakBonus: streakEnabled ? streakBonus(streak) : 0, streak };
}

/** Players who gave the same answer each lose half of its base points. */
export function clashPenalties(entries: { playerId: string; answer: string | null; base: number }[]): Map<string, number> {
  const groups = new Map<string, { playerId: string; base: number }[]>();
  for (const e of entries) {
    if (e.answer === null) continue;
    const group = groups.get(e.answer) ?? [];
    group.push(e);
    groups.set(e.answer, group);
  }
  const out = new Map<string, number>();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    for (const e of group) out.set(e.playerId, Math.floor(e.base / 2));
  }
  return out;
}

export interface RankInput {
  playerId: string;
  score: number;
  /** Highest points from a single round. */
  bestRound: number;
  totalTimeMs: number;
}

/**
 * Score decides; then the better single answer; then the faster total.
 * Players equal on all three share a rank.
 */
export function rankPlayers<T extends RankInput>(entries: T[]): (T & { rank: number })[] {
  const compare = (a: RankInput, b: RankInput) =>
    b.score - a.score || b.bestRound - a.bestRound || a.totalTimeMs - b.totalTimeMs;
  const sorted = [...entries].sort(compare);
  let rank = 0;
  return sorted.map((entry, i) => {
    if (i === 0 || compare(sorted[i - 1]!, entry) !== 0) rank = i + 1;
    return { ...entry, rank };
  });
}
