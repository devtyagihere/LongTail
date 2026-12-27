import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Question } from '@longtail/shared';
import { parseQuestionsJson } from './format';
import { buildIndex, matchAnswer } from './match';
import { normalize } from './normalize';

export function readBankFiles(dir: string): { questions: Question[]; errors: string[] } {
  const questions: Question[] = [];
  const errors: string[] = [];
  for (const name of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const parsed = parseQuestionsJson(readFileSync(join(dir, name), 'utf8'));
    errors.push(...parsed.errors.map((e) => `${name} #${e.row}: ${e.message}`));
    for (const { question, row } of parsed.items) {
      if (!question.id) errors.push(`${name} #${row}: core questions need an id`);
      else questions.push({ ...question, id: question.id });
    }
  }
  return { questions, errors };
}

/** Bank-wide rules on top of per-question validation. */
export function checkBank(questions: Question[]): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  const prompts = new Map<string, string>();
  for (const q of questions) {
    if (ids.has(q.id)) problems.push(`${q.id}: duplicate id`);
    ids.add(q.id);
    const key = normalize(q.prompt);
    if (prompts.has(key)) problems.push(`${q.id}: same prompt as ${prompts.get(key)}`);
    prompts.set(key, q.id);
    if (q.answers.length < 4) problems.push(`${q.id}: only ${q.answers.length} answers`);
    const top = q.answers.filter((a) => a.tier === 6).length;
    if (top !== 1) problems.push(`${q.id}: needs exactly one top-tier answer, has ${top}`);
    // Every listed spelling must resolve to its own answer.
    const index = buildIndex(q);
    q.answers.forEach((entry, i) => {
      for (const form of [entry.answer, ...entry.aliases]) {
        if (matchAnswer(index, form) !== i) problems.push(`${q.id}: "${form}" does not match its own answer`);
      }
    });
  }
  return problems;
}
