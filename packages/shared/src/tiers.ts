/** The rarity ladder. Every accepted answer sits on exactly one rung. */
export type TierId = 1 | 2 | 3 | 4 | 5 | 6;

export type TierKey = 'herd' | 'decoy' | 'solid' | 'scarce' | 'cult' | 'longtail';

export interface Tier {
  id: TierId;
  key: TierKey;
  name: string;
  points: number;
  blurb: string;
}

export const TIERS: readonly Tier[] = [
  { id: 1, key: 'herd', name: 'Herd', points: 10, blurb: 'The first thing everyone says.' },
  { id: 2, key: 'decoy', name: 'Decoy', points: 15, blurb: 'Feels clever. Plenty of people think so too.' },
  { id: 3, key: 'solid', name: 'Solid', points: 30, blurb: 'A good answer that takes a second.' },
  { id: 4, key: 'scarce', name: 'Scarce', points: 60, blurb: 'Not many players get here.' },
  { id: 5, key: 'cult', name: 'Cult', points: 85, blurb: 'Deep-cut knowledge.' },
  { id: 6, key: 'longtail', name: 'Longtail', points: 100, blurb: 'One per prompt: the far end of the curve.' },
];

export const TIER_IDS: readonly TierId[] = [1, 2, 3, 4, 5, 6];

export function tierById(id: TierId): Tier {
  return TIERS[id - 1] as Tier;
}

export function isTierId(value: unknown): value is TierId {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 6;
}

export const MAX_ROUND_POINTS = 100;
/** Fuse format: points that fill a player's meter and earn a spare life. */
export const FUSE_METER = 600;
export const STREAK_STEP = 5;
export const STREAK_BONUS_CAP = 25;

/**
 * Bonus for the answer that brings a streak to `streak` consecutive accepted rounds.
 * The first answer earns nothing extra; each further one adds 5, up to 25.
 */
export function streakBonus(streak: number): number {
  if (streak < 2) return 0;
  return Math.min((streak - 1) * STREAK_STEP, STREAK_BONUS_CAP);
}
