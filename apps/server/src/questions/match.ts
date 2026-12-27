import type { AnswerEntry, Question } from '@longtail/shared';
import { editDistance, normalize, singular, squash, stripGeneric } from './normalize';

const AMBIGUOUS = -1;

export interface MatchIndex {
  exact: Map<string, number>;
  squashed: Map<string, number>;
  singular: Map<string, number>;
  forms: { form: string; index: number }[];
}

export function answerForms(entry: AnswerEntry): string[] {
  return [entry.answer, ...entry.aliases];
}

export function buildIndex(question: Pick<Question, 'answers'>): MatchIndex {
  const out: MatchIndex = { exact: new Map(), squashed: new Map(), singular: new Map(), forms: [] };
  const add = (map: Map<string, number>, key: string, index: number) => {
    const current = map.get(key);
    if (current === undefined) map.set(key, index);
    else if (current !== index) map.set(key, AMBIGUOUS);
  };
  question.answers.forEach((entry, index) => {
    for (const raw of answerForms(entry)) {
      const n = normalize(raw);
      if (!n) continue;
      const s = squash(n);
      add(out.exact, n, index);
      add(out.squashed, s, index);
      add(out.singular, singular(s), index);
      out.forms.push({ form: s, index });
    }
  });
  return out;
}

function fuzzyBudget(a: string, b: string): number {
  const shortest = Math.min(a.length, b.length);
  return shortest >= 9 ? 2 : shortest >= 5 ? 1 : 0;
}

/**
 * Returns the position of the matched answer, or null.
 *
 * `isKnownEntity` says whether a string is a real answer somewhere in the bank.
 * It stops typo tolerance from turning "Iceland" into "Ireland".
 */
export function matchAnswer(
  index: MatchIndex,
  input: string,
  isKnownEntity: (squashed: string) => boolean = () => false,
): number | null {
  const n = normalize(input);
  if (!n) return null;
  const s = squash(n);
  const hit = (i: number | undefined) => (i === undefined || i === AMBIGUOUS ? null : i);

  const direct = hit(index.exact.get(n)) ?? hit(index.squashed.get(s));
  if (direct !== null) return direct;

  const bare = stripGeneric(n);
  if (bare && bare !== n) {
    const found = hit(index.exact.get(bare)) ?? hit(index.squashed.get(squash(bare)));
    if (found !== null) return found;
  }

  const plural = hit(index.singular.get(singular(s)));
  if (plural !== null) return plural;

  if (/\d/.test(s) || isKnownEntity(s)) return null;

  let bestDistance = Infinity;
  const best = new Set<number>();
  for (const { form, index: i } of index.forms) {
    const budget = fuzzyBudget(s, form);
    if (budget === 0 || form[0] !== s[0] || /\d/.test(form)) continue;
    const d = editDistance(s, form, budget);
    if (d > budget || d > bestDistance) continue;
    if (d < bestDistance) {
      bestDistance = d;
      best.clear();
    }
    best.add(i);
  }
  return best.size === 1 ? [...best][0]! : null;
}

/** Two listed answers that collide would make scoring depend on list order. */
export function findDuplicateAnswers(answers: AnswerEntry[]): string[] {
  const seen = new Map<string, number>();
  const clashes: string[] = [];
  answers.forEach((entry, index) => {
    for (const raw of answerForms(entry)) {
      const key = squash(normalize(raw));
      if (!key) {
        clashes.push(`"${raw}" has no letters or numbers`);
        continue;
      }
      const other = seen.get(key);
      if (other !== undefined && other !== index) clashes.push(`"${raw}" is listed twice`);
      seen.set(key, index);
    }
  });
  return clashes;
}
