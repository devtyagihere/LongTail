import { z } from 'zod';
import { CATEGORY_SLUGS, type CategorySlug, type DifficultyChoice } from './categories';

export type GameFormat = 'rounds' | 'fuse';

export interface GameSettings {
  /** "rounds": everyone answers each prompt at once. "fuse": pass the turn before it blows. */
  format: GameFormat;
  rounds: number;
  timeLimit: number;
  /** Empty means every category. */
  categories: CategorySlug[];
  difficulty: DifficultyChoice;
  streakBonus: boolean;
  /** Players who give the same answer each receive half. */
  clash: boolean;
  /** Fuse format only. */
  lives: number;
  maxPlayers: number;
}

export const LIMITS = {
  rounds: { min: 3, max: 15 },
  timeLimit: { min: 10, max: 60 },
  maxPlayers: { min: 2, max: 12 },
  lives: { min: 1, max: 3 },
} as const;

export const DEFAULT_SETTINGS: GameSettings = {
  format: 'rounds',
  rounds: 7,
  timeLimit: 25,
  categories: [],
  difficulty: 'mixed',
  streakBonus: true,
  clash: true,
  lives: 2,
  maxPlayers: 8,
};

const int = (min: number, max: number) => z.number().int().min(min).max(max);

export const settingsPatchSchema = z
  .object({
    format: z.enum(['rounds', 'fuse']),
    rounds: int(LIMITS.rounds.min, LIMITS.rounds.max),
    timeLimit: int(LIMITS.timeLimit.min, LIMITS.timeLimit.max),
    categories: z.array(z.enum(CATEGORY_SLUGS)).max(CATEGORY_SLUGS.length),
    difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']),
    streakBonus: z.boolean(),
    clash: z.boolean(),
    lives: int(LIMITS.lives.min, LIMITS.lives.max),
    maxPlayers: int(LIMITS.maxPlayers.min, LIMITS.maxPlayers.max),
  })
  .partial()
  .strict();

export type SettingsPatch = z.infer<typeof settingsPatchSchema>;

export function mergeSettings(base: GameSettings, patch: SettingsPatch | undefined): GameSettings {
  const next: GameSettings = { ...base };
  for (const [key, value] of Object.entries(patch ?? {})) {
    if (value !== undefined) (next as unknown as Record<string, unknown>)[key] = value;
  }
  next.categories = [...new Set(next.categories)];
  return next;
}

/** Only games under standard rules count towards the "best game" leaderboard. */
export function isStandardRules(s: GameSettings): boolean {
  return (
    s.format === 'rounds' &&
    s.rounds === DEFAULT_SETTINGS.rounds &&
    s.timeLimit === DEFAULT_SETTINGS.timeLimit &&
    s.difficulty === 'mixed' &&
    s.categories.length === 0 &&
    s.streakBonus
  );
}
