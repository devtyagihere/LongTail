import {
  CATEGORIES,
  questionInputSchema,
  type AnswerEntry,
  type Difficulty,
  type Question,
  type QuestionInput,
  type TierId,
} from '@longtail/shared';
import { parse } from 'csv-parse/sync';
import { findDuplicateAnswers } from './match';
import { normalize } from './normalize';

export interface ParsedQuestions {
  items: { row: number; question: QuestionInput }[];
  errors: { row: number; message: string }[];
  total: number;
}

/** A single right answer (classic trivia imports) is worth more on harder questions. */
const SINGLE_ANSWER_TIER: Record<Difficulty, TierId> = { easy: 3, medium: 4, hard: 5 };

type Loose = Record<string, unknown>;

function categorySlug(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const key = value.trim().toLowerCase();
  const found = CATEGORIES.find((c) => c.slug === key || c.name.toLowerCase() === key || c.short.toLowerCase() === key);
  return found?.slug ?? value;
}

/** "Netherlands|Holland" -> answer plus aliases. */
function splitAnswer(text: string, tier: unknown): Loose {
  const [answer = '', ...aliases] = text.split('|').map((p) => p.trim()).filter(Boolean);
  return { answer, aliases, tier };
}

function answersFrom(raw: Loose, difficulty: Difficulty): unknown {
  if (Array.isArray(raw.answers)) {
    return raw.answers.map((a) => (typeof a === 'string' ? splitAnswer(a, SINGLE_ANSWER_TIER[difficulty]) : a));
  }
  const tiers = raw.tiers;
  if (tiers && typeof tiers === 'object') {
    return Object.entries(tiers as Record<string, unknown>).flatMap(([tier, list]) =>
      Array.isArray(list) ? list.map((a) => splitAnswer(String(a), Number(tier))) : [],
    );
  }
  const single = raw.answer ?? raw.correctAnswer ?? raw.correct_answer;
  if (typeof single === 'string' || typeof single === 'number') {
    const extra = raw.alternatives ?? raw.acceptedAnswers ?? raw.accepted_answers ?? raw.aliases ?? [];
    const aliases = Array.isArray(extra) ? extra.map(String) : String(extra).split('|');
    return [
      {
        answer: String(single).trim(),
        aliases: aliases.map((a) => a.trim()).filter(Boolean),
        tier: SINGLE_ANSWER_TIER[difficulty],
      },
    ];
  }
  return [];
}

function validate(raw: Loose, row: number, out: ParsedQuestions): void {
  const difficulty = (typeof raw.difficulty === 'string' ? raw.difficulty.trim().toLowerCase() : 'medium') as Difficulty;
  const candidate = {
    ...(raw.id ? { id: String(raw.id).trim() } : {}),
    category: categorySlug(raw.category),
    difficulty: difficulty || 'medium',
    prompt: raw.prompt ?? raw.question,
    explanation: raw.explanation,
    answers: answersFrom(raw, difficulty),
  };
  const parsed = questionInputSchema.safeParse(candidate);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    out.errors.push({ row, message: `${issue?.path.join('.') || 'question'}: ${issue?.message ?? 'invalid'}` });
    return;
  }
  const duplicates = findDuplicateAnswers(parsed.data.answers);
  if (duplicates.length > 0) {
    out.errors.push({ row, message: duplicates[0]! });
    return;
  }
  out.items.push({ row, question: parsed.data });
}

export function parseQuestionsJson(text: string): ParsedQuestions {
  const out: ParsedQuestions = { items: [], errors: [], total: 0 };
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^﻿/, ''));
  } catch (err) {
    out.errors.push({ row: 0, message: `Not valid JSON: ${(err as Error).message}` });
    return out;
  }
  const root = data as Loose;
  const list = Array.isArray(data) ? data : Array.isArray(root?.questions) ? root.questions : null;
  if (!list) {
    out.errors.push({ row: 0, message: 'Expected an array of questions, or an object with a "questions" array.' });
    return out;
  }
  const fallbackCategory = Array.isArray(data) ? undefined : root.category;
  out.total = list.length;
  list.forEach((item: unknown, i: number) => {
    if (!item || typeof item !== 'object') {
      out.errors.push({ row: i + 1, message: 'Not an object' });
      return;
    }
    validate({ category: fallbackCategory, ...(item as Loose) }, i + 1, out);
  });
  return out;
}

/**
 * CSV with a header row. Either one row per question (answer + alternatives, or
 * tier1..tier6 columns) or one row per answer (with a tier column), grouped by prompt.
 */
export function parseQuestionsCsv(text: string): ParsedQuestions {
  const out: ParsedQuestions = { items: [], errors: [], total: 0 };
  let rows: Record<string, string>[];
  try {
    rows = parse(text, {
      bom: true,
      columns: (header: string[]) => header.map((h) => h.trim().toLowerCase().replace(/[\s-]+/g, '_')),
      skip_empty_lines: true,
      relax_column_count: true,
      trim: true,
    }) as Record<string, string>[];
  } catch (err) {
    out.errors.push({ row: 0, message: `Not valid CSV: ${(err as Error).message}` });
    return out;
  }

  const groups = new Map<string, { row: number; raw: Loose; answers: Loose[] }>();
  rows.forEach((record, i) => {
    const row = i + 2;
    const prompt = record.prompt || record.question || '';
    const key = `${(record.category || '').toLowerCase()}|${normalize(prompt)}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        row,
        raw: {
          id: record.id || undefined,
          category: record.category,
          difficulty: record.difficulty || 'medium',
          prompt,
          explanation: record.explanation,
        },
        answers: [],
      };
      groups.set(key, group);
    }
    if (!group.raw.explanation && record.explanation) group.raw.explanation = record.explanation;

    const difficulty = String(group.raw.difficulty).toLowerCase() as Difficulty;
    for (let tier = 1; tier <= 6; tier++) {
      const cell = record[`tier${tier}`] || record[`tier_${tier}`];
      if (cell) group.answers.push(...cell.split(';').filter((a) => a.trim()).map((a) => splitAnswer(a, tier)));
    }
    const single = record.answer || record.correct_answer;
    if (single) {
      const aliases = record.aliases || record.alternatives || record.accepted_answers || record.accepted_alternatives || '';
      group.answers.push({
        answer: single,
        aliases: aliases.split('|').map((a) => a.trim()).filter(Boolean),
        tier: record.tier ? Number(record.tier) : (SINGLE_ANSWER_TIER[difficulty] ?? 4),
      });
    }
  });

  out.total = groups.size;
  for (const group of groups.values()) validate({ ...group.raw, answers: group.answers }, group.row, out);
  return out;
}

/** The same shape as data/questions/*.json, so an export can be re-imported. */
export function toBankJson(questions: readonly Question[]): string {
  const out = questions.map((q) => {
    const tiers: Record<string, string[]> = {};
    for (const a of [...q.answers].sort((x, y) => x.tier - y.tier)) {
      (tiers[a.tier] ??= []).push([a.answer, ...a.aliases].join('|'));
    }
    return { id: q.id, category: q.category, difficulty: q.difficulty, prompt: q.prompt, explanation: q.explanation, tiers };
  });
  return `${JSON.stringify({ questions: out }, null, 2)}\n`;
}

export function toCsv(questions: readonly Question[]): string {
  const cell = (value: string | number) => {
    let s = String(value);
    // Stop spreadsheet programs from running a cell as a formula.
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = ['id,category,difficulty,prompt,explanation,answer,aliases,tier'];
  for (const q of questions) {
    for (const a of q.answers as AnswerEntry[]) {
      lines.push(
        [q.id, q.category, q.difficulty, q.prompt, q.explanation, a.answer, a.aliases.join('|'), a.tier].map(cell).join(','),
      );
    }
  }
  return `${lines.join('\n')}\n`;
}
