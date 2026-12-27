import type { CategorySlug, Difficulty, DifficultyChoice, Question } from '@longtail/shared';

export type Rng = () => number;

export interface PickOptions {
  count: number;
  /** Empty means every category. */
  categories: readonly CategorySlug[];
  difficulty: DifficultyChoice;
  /** Ids already seen this session. Only reused when nothing else is left. */
  exclude?: ReadonlySet<string>;
  /** Only questions with at least this many answers. */
  minAnswers?: number;
  rng?: Rng;
}

/** Mixed games open gently and finish hard. */
export function difficultyPlan(count: number): Difficulty[] {
  const easy = Math.round(count * 0.3);
  const hard = Math.round(count * 0.25);
  return [
    ...Array<Difficulty>(easy).fill('easy'),
    ...Array<Difficulty>(count - easy - hard).fill('medium'),
    ...Array<Difficulty>(hard).fill('hard'),
  ];
}

export function shuffle<T>(items: readonly T[], rng: Rng = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export function pickQuestions(pool: readonly Question[], options: PickOptions): Question[] {
  const { count, categories, difficulty, exclude = new Set<string>(), minAnswers = 1, rng = Math.random } = options;
  const inCategory = pool.filter(
    (q) => (categories.length === 0 || categories.includes(q.category)) && q.answers.length >= minAnswers,
  );
  const eligible = difficulty === 'mixed' ? inCategory : inCategory.filter((q) => q.difficulty === difficulty);
  const plan: Difficulty[] =
    difficulty !== 'mixed'
      ? Array<Difficulty>(count).fill(difficulty)
      : count >= 3
        ? difficultyPlan(count)
        : // A single draw (practice, fuse) has no ramp, so roll for it.
          Array.from({ length: count }, () => {
            const roll = rng();
            return roll < 0.35 ? 'easy' : roll < 0.75 ? 'medium' : 'hard';
          });

  const chosen: Question[] = [];
  const chosenIds = new Set<string>();
  const usedCategories = new Map<string, number>();

  for (const wanted of plan) {
    const open = eligible.filter((q) => !chosenIds.has(q.id));
    if (open.length === 0) break;
    const fresh = open.filter((q) => !exclude.has(q.id));
    // Prefer unseen over the planned difficulty: a repeat is worse than a harder question.
    const base = fresh.length > 0 ? fresh : open;
    const atLevel = base.filter((q) => q.difficulty === wanted);
    let candidates = atLevel.length > 0 ? atLevel : base;

    // Spread the game across categories.
    const least = Math.min(...candidates.map((q) => usedCategories.get(q.category) ?? 0));
    candidates = candidates.filter((q) => (usedCategories.get(q.category) ?? 0) === least);
    // Choose the category first so large categories do not dominate.
    const names = [...new Set(candidates.map((q) => q.category))];
    const category = names[Math.floor(rng() * names.length)]!;
    const inPick = candidates.filter((q) => q.category === category);
    const pick = inPick[Math.floor(rng() * inPick.length)]!;

    chosen.push(pick);
    chosenIds.add(pick.id);
    usedCategories.set(category, (usedCategories.get(category) ?? 0) + 1);
  }
  return chosen;
}

/** Deterministic generator (mulberry32) for the Daily Challenge. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
