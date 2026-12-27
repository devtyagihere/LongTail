import { describe, expect, it } from 'vitest';
import { buildIndex, findDuplicateAnswers, matchAnswer } from '../src/questions/match';
import { editDistance, normalize, wordsToNumber } from '../src/questions/normalize';

const entry = (answer: string, ...aliases: string[]) => ({ answer, aliases, tier: 3 as const });
const match = (answers: ReturnType<typeof entry>[], input: string, known: string[] = []) => {
  const i = matchAnswer(buildIndex({ answers }), input, (s) => known.includes(s));
  return i === null ? null : answers[i]!.answer;
};

describe('normalisation', () => {
  it('ignores case, accents, punctuation and a leading article', () => {
    expect(normalize('  The  Côte d’Ivoire! ')).toBe('cote divoire');
    expect(normalize('Tom & Jerry')).toBe('tom and jerry');
    expect(normalize('St. Lucia')).toBe('saint lucia');
  });

  it('keeps blood groups apart', () => {
    expect(normalize('O+')).toBe('o plus');
    expect(normalize('O-')).toBe('o negative');
    expect(normalize('A positive')).toBe('a positive');
    expect(normalize('A-')).toBe('a negative');
  });

  it('reads whole numbers written in words', () => {
    expect(wordsToNumber('twenty one')).toBe(21);
    expect(wordsToNumber('one hundred and eighty')).toBe(180);
    expect(wordsToNumber('seven samurai')).toBeNull();
  });
});

describe('matching', () => {
  it('accepts aliases and spacing differences', () => {
    const answers = [entry('Netherlands', 'Holland'), entry('Spider-Man')];
    expect(match(answers, 'holland')).toBe('Netherlands');
    expect(match(answers, 'spiderman')).toBe('Spider-Man');
  });

  it('accepts plurals and added place words', () => {
    const answers = [entry('Cherry'), entry('Mushroom'), entry('Sahara'), entry('Thames')];
    expect(match(answers, 'cherries')).toBe('Cherry');
    expect(match(answers, 'Mushrooms')).toBe('Mushroom');
    expect(match(answers, 'sahara desert')).toBe('Sahara');
    expect(match(answers, 'river thames')).toBe('Thames');
  });

  it('forgives small typos in longer words only', () => {
    const answers = [entry('Switzerland'), entry('Iran'), entry('Sweden')];
    expect(match(answers, 'Switzerlnad')).toBe('Switzerland');
    expect(match(answers, 'Swedn')).toBe('Sweden');
    expect(match(answers, 'Iraq')).toBeNull();
  });

  it('never turns one real answer into another', () => {
    const answers = [entry('Ireland'), entry('Australia')];
    expect(match(answers, 'Iceland', ['iceland'])).toBeNull();
    expect(match(answers, 'Austria', ['austria'])).toBeNull();
  });

  it('is exact about numbers', () => {
    const answers = [entry('13'), entry('1000', 'One thousand')];
    expect(match(answers, 'thirteen')).toBe('13');
    expect(match(answers, '23')).toBeNull();
    expect(match(answers, '10000')).toBeNull();
  });

  it('rejects a guess that is equally close to two answers', () => {
    expect(match([entry('Marten'), entry('Martin')], 'Martun')).toBeNull();
  });

  it('flags lists where two answers collide', () => {
    expect(findDuplicateAnswers([entry('Nine'), entry('9')])).toHaveLength(1);
    expect(findDuplicateAnswers([entry('Peru'), entry('Chile')])).toHaveLength(0);
  });

  it('measures edit distance including swaps', () => {
    expect(editDistance('abcd', 'abdc', 2)).toBe(1);
    expect(editDistance('kitten', 'sitting', 2)).toBe(3);
  });
});
