import { CATEGORY_SLUGS } from '@longtail/shared';
import { describe, expect, it } from 'vitest';
import { difficultyPlan, pickQuestions, seededRng } from '../src/questions/selection';
import { questions } from './fixtures';

const pool = questions(90);
const ids = (list: { id: string }[]) => list.map((q) => q.id);

describe('question selection', () => {
  it('never repeats within a game and spreads categories', () => {
    for (let run = 0; run < 50; run++) {
      const picked = pickQuestions(pool, { count: 10, categories: [], difficulty: 'mixed' });
      expect(new Set(ids(picked)).size).toBe(10);
      expect(new Set(picked.map((q) => q.category)).size).toBe(CATEGORY_SLUGS.length);
    }
  });

  it('avoids questions already seen this session', () => {
    const seen = new Set<string>();
    for (let game = 0; game < 12; game++) {
      const picked = pickQuestions(pool, { count: 7, categories: [], difficulty: 'mixed', exclude: seen });
      for (const id of ids(picked)) {
        expect(seen.has(id)).toBe(false);
        seen.add(id);
      }
    }
    expect(seen.size).toBe(84);
  });

  it('reuses old questions only once nothing new is left', () => {
    const seen = new Set(ids(pool).slice(0, 87));
    const picked = pickQuestions(pool, { count: 7, categories: [], difficulty: 'mixed', exclude: seen });
    expect(picked).toHaveLength(7);
    expect(picked.filter((q) => !seen.has(q.id))).toHaveLength(3);
  });

  it('honours category and difficulty filters', () => {
    const picked = pickQuestions(pool, { count: 3, categories: ['history'], difficulty: 'hard' });
    expect(picked.length).toBeGreaterThan(0);
    expect(picked.every((q) => q.category === 'history' && q.difficulty === 'hard')).toBe(true);
  });

  it('ramps from easy to hard in mixed games', () => {
    expect(difficultyPlan(7)).toEqual(['easy', 'easy', 'medium', 'medium', 'medium', 'hard', 'hard']);
    const picked = pickQuestions(pool, { count: 7, categories: [], difficulty: 'mixed' });
    expect(picked.map((q) => q.difficulty)).toEqual(difficultyPlan(7));
  });

  it('is deterministic with a seeded generator', () => {
    const run = (seed: number) =>
      ids(pickQuestions(pool, { count: 7, categories: [], difficulty: 'mixed', rng: seededRng(seed) }));
    expect(run(42)).toEqual(run(42));
    expect(run(42)).not.toEqual(run(43));
  });

  it('is random between games', () => {
    const games = new Set(
      Array.from({ length: 20 }, () => ids(pickQuestions(pool, { count: 7, categories: [], difficulty: 'mixed' })).join()),
    );
    expect(games.size).toBeGreaterThan(15);
  });
});
