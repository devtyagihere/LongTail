export const CATEGORIES = [
  { slug: 'general', name: 'General Knowledge', short: 'General' },
  { slug: 'science', name: 'Science & Technology', short: 'Science' },
  { slug: 'geography', name: 'Geography', short: 'Geography' },
  { slug: 'history', name: 'History', short: 'History' },
  { slug: 'sports', name: 'Sports', short: 'Sports' },
  { slug: 'entertainment', name: 'Movies & Entertainment', short: 'Screen' },
  { slug: 'logic', name: 'Maths & Logic', short: 'Logic' },
  { slug: 'internet', name: 'Internet Culture & Memes', short: 'Internet' },
  { slug: 'india', name: 'Indian Culture & GK', short: 'India' },
  { slug: 'oddities', name: 'Unusual Facts', short: 'Oddities' },
] as const;

export type CategorySlug = (typeof CATEGORIES)[number]['slug'];

export const CATEGORY_SLUGS = CATEGORIES.map((c) => c.slug) as [CategorySlug, ...CategorySlug[]];

export function isCategorySlug(value: string): value is CategorySlug {
  return (CATEGORY_SLUGS as readonly string[]).includes(value);
}

export function categoryName(slug: string): string {
  return CATEGORIES.find((c) => c.slug === slug)?.name ?? slug;
}

export function categoryShort(slug: string): string {
  return CATEGORIES.find((c) => c.slug === slug)?.short ?? slug;
}

export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
export type DifficultyChoice = Difficulty | 'mixed';
