import { streakBonus, TIERS } from '@longtail/shared';
import { describe, expect, it } from 'vitest';
import { clashPenalties, rankPlayers, scoreAnswer } from '../src/game/scoring';

describe('scoring', () => {
  it('uses the six-rung ladder', () => {
    expect(TIERS.map((t) => t.points)).toEqual([10, 15, 30, 60, 85, 100]);
  });

  it('adds 5 per consecutive round, capped at 25', () => {
    expect([1, 2, 3, 6, 7, 20].map(streakBonus)).toEqual([0, 5, 10, 25, 25, 25]);
  });

  it('scores an answer from its tier and the streak so far', () => {
    expect(scoreAnswer(6, 2, true)).toEqual({ base: 100, streakBonus: 10, streak: 3 });
    expect(scoreAnswer(4, 2, false)).toEqual({ base: 60, streakBonus: 0, streak: 3 });
  });

  it('halves shared answers only', () => {
    const penalties = clashPenalties([
      { playerId: 'a', answer: 'Peru', base: 15 },
      { playerId: 'b', answer: 'Peru', base: 15 },
      { playerId: 'c', answer: 'Chile', base: 60 },
      { playerId: 'd', answer: null, base: 0 },
      { playerId: 'e', answer: null, base: 0 },
    ]);
    expect(Object.fromEntries(penalties)).toEqual({ a: 7, b: 7 });
  });

  it('breaks ties on the best single round, then speed', () => {
    const ranked = rankPlayers([
      { playerId: 'slow', score: 100, bestRound: 60, totalTimeMs: 9000 },
      { playerId: 'big', score: 100, bestRound: 85, totalTimeMs: 20000 },
      { playerId: 'fast', score: 100, bestRound: 60, totalTimeMs: 4000 },
      { playerId: 'twin', score: 100, bestRound: 60, totalTimeMs: 4000 },
      { playerId: 'last', score: 10, bestRound: 10, totalTimeMs: 1 },
    ]);
    expect(ranked.map((r) => [r.playerId, r.rank])).toEqual([
      ['big', 1],
      ['fast', 2],
      ['twin', 2],
      ['slow', 4],
      ['last', 5],
    ]);
  });
});
