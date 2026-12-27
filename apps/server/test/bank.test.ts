import { resolve } from 'node:path';
import { CATEGORY_SLUGS, DIFFICULTIES } from '@longtail/shared';
import { describe, expect, it } from 'vitest';
import { SERVER_ROOT } from '../src/config';
import { QuestionBank } from '../src/questions/bank';
import { checkBank, readBankFiles } from '../src/questions/files';
import { normalize } from '../src/questions/normalize';

const { questions, errors } = readBankFiles(resolve(SERVER_ROOT, '../../data/questions'));

describe('the shipped question bank', () => {
  it('parses without errors or collisions', () => {
    expect(errors).toEqual([]);
    expect(checkBank(questions)).toEqual([]);
  });

  it('has at least 500 unique prompts across every category and difficulty', () => {
    expect(questions.length).toBeGreaterThanOrEqual(500);
    expect(new Set(questions.map((q) => normalize(q.prompt))).size).toBe(questions.length);
    for (const category of CATEGORY_SLUGS) {
      const inCategory = questions.filter((q) => q.category === category);
      expect(inCategory.length).toBeGreaterThanOrEqual(45);
      for (const difficulty of DIFFICULTIES) expect(inCategory.some((q) => q.difficulty === difficulty)).toBe(true);
    }
  });

  it('gives every question an explanation and several tiers', () => {
    for (const q of questions) {
      expect(q.explanation.length, q.id).toBeGreaterThan(10);
      expect(new Set(q.answers.map((a) => a.tier)).size, q.id).toBeGreaterThanOrEqual(2);
    }
  });

  it('judges real guesses sensibly', () => {
    const bank = new QuestionBank(questions);
    const find = (prompt: string) => questions.find((q) => q.prompt === prompt)!;
    const france = find('Name a country that shares a land border with France');
    const answer = (input: string) => {
      const i = bank.match(france, input);
      return i === null ? null : france.answers[i]!.answer;
    };
    expect(answer('spain')).toBe('Spain');
    expect(answer('Luxemburg')).toBe('Luxembourg');
    expect(answer('holland')).toBe('Netherlands');
    expect(answer('Austria')).toBeNull();
    expect(answer('asdfgh')).toBeNull();
  });
});
