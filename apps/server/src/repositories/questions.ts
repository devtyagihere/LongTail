import { randomBytes } from 'node:crypto';
import type {
  AdminQuestion,
  CategorySlug,
  Difficulty,
  Question,
  QuestionInput,
  QuestionSource,
  QuestionStatus,
} from '@longtail/shared';
import type { Db, Queryable } from '../db/client';
import { normalize } from '../questions/normalize';

interface Row {
  id: string;
  category: CategorySlug;
  difficulty: Difficulty;
  prompt: string;
  explanation: string;
  answers: Question['answers'];
  status: QuestionStatus;
  source: QuestionSource;
  times_asked: number;
  times_answered: number;
  updated_at: Date | string;
}

const toQuestion = (r: Row): Question => ({
  id: r.id,
  category: r.category,
  difficulty: r.difficulty,
  prompt: r.prompt,
  explanation: r.explanation,
  answers: r.answers,
});

const toAdmin = (r: Row): AdminQuestion => ({
  ...toQuestion(r),
  status: r.status,
  source: r.source,
  timesAsked: r.times_asked,
  timesAnswered: r.times_answered,
  updatedAt: new Date(r.updated_at).toISOString(),
});

export class DuplicateQuestionError extends Error {
  constructor(prompt: string) {
    super(`Another question already uses the prompt "${prompt}".`);
  }
}

const isUniqueViolation = (err: unknown) => (err as { code?: string }).code === '23505';

export function questionId(category: string, prompt: string): string {
  const slug = normalize(prompt.replace(/^name\s+/i, ''))
    .replace(/ /g, '-')
    .slice(0, 60)
    .replace(/-+$/, '');
  return `${category.slice(0, 3)}-${slug || 'question'}-${randomBytes(3).toString('hex')}`;
}

export async function loadPublished(db: Queryable): Promise<Question[]> {
  const { rows } = await db.query<Row>(`SELECT * FROM questions WHERE status = 'published' ORDER BY id`);
  return rows.map(toQuestion);
}

export async function countAll(db: Queryable): Promise<number> {
  const { rows } = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM questions');
  return rows[0]!.n;
}

/**
 * Loads the core bank. New ids are inserted; with `overwrite`, core rows nobody
 * has edited are refreshed. Admin edits and deletions are always preserved.
 */
export async function seedCore(
  db: Db,
  questions: Question[],
  options: { overwrite?: boolean } = {},
): Promise<{ inserted: number; updated: number }> {
  return db.tx(async (tx) => {
    const { rows: gone } = await tx.query<{ id: string }>('SELECT id FROM deleted_questions');
    const deleted = new Set(gone.map((r) => r.id));
    const { rows: present } = await tx.query<{ id: string; source: string; prompt_key: string }>(
      'SELECT id, source, prompt_key FROM questions',
    );
    const byId = new Map(present.map((r) => [r.id, r]));
    const keys = new Set(present.map((r) => r.prompt_key));

    const fresh = questions.filter((q) => !deleted.has(q.id) && !byId.has(q.id) && !keys.has(normalize(q.prompt)));
    for (let at = 0; at < fresh.length; at += 40) {
      const batch = fresh.slice(at, at + 40);
      const values: unknown[] = [];
      const tuples = batch.map((q) => {
        values.push(q.id, q.category, q.difficulty, q.prompt, normalize(q.prompt), q.explanation, JSON.stringify(q.answers));
        const n = values.length;
        return `($${n - 6}, $${n - 5}, $${n - 4}, $${n - 3}, $${n - 2}, $${n - 1}, $${n}::jsonb)`;
      });
      await tx.query(
        `INSERT INTO questions (id, category, difficulty, prompt, prompt_key, explanation, answers)
         VALUES ${tuples.join(', ')} ON CONFLICT DO NOTHING`,
        values,
      );
    }

    let updated = 0;
    if (options.overwrite) {
      for (const q of questions) {
        if (byId.get(q.id)?.source !== 'core') continue;
        const { rows } = await tx.query(
          `UPDATE questions SET category = $2, difficulty = $3, prompt = $4, prompt_key = $5,
                  explanation = $6, answers = $7::jsonb, updated_at = now()
            WHERE id = $1 AND (category, difficulty, prompt, explanation, answers)
                  IS DISTINCT FROM ($2::text, $3::text, $4::text, $6::text, $7::jsonb)
          RETURNING id`,
          [q.id, q.category, q.difficulty, q.prompt, normalize(q.prompt), q.explanation, JSON.stringify(q.answers)],
        );
        updated += rows.length;
      }
    }
    return { inserted: fresh.length, updated };
  });
}

export interface AdminFilter {
  search?: string;
  category?: CategorySlug;
  difficulty?: Difficulty;
  status?: QuestionStatus;
  source?: QuestionSource;
  page: number;
  pageSize: number;
}

export async function listAdmin(db: Queryable, f: AdminFilter): Promise<{ items: AdminQuestion[]; total: number }> {
  const where: string[] = [];
  const params: unknown[] = [];
  const add = (clause: (n: number) => string, value: unknown) => {
    params.push(value);
    where.push(clause(params.length));
  };
  if (f.category) add((n) => `category = $${n}`, f.category);
  if (f.difficulty) add((n) => `difficulty = $${n}`, f.difficulty);
  if (f.status) add((n) => `status = $${n}`, f.status);
  if (f.source) add((n) => `source = $${n}`, f.source);
  if (f.search) {
    add(
      (n) => `(prompt ILIKE $${n} OR id ILIKE $${n} OR answers::text ILIKE $${n})`,
      `%${f.search.replace(/[\\%_]/g, '\\$&')}%`,
    );
  }
  const filter = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM questions ${filter}`, params);
  const { rows } = await db.query<Row>(
    `SELECT * FROM questions ${filter} ORDER BY updated_at DESC, id
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, f.pageSize, (f.page - 1) * f.pageSize],
  );
  return { items: rows.map(toAdmin), total: total.rows[0]!.n };
}

export async function listForExport(db: Queryable): Promise<Question[]> {
  const { rows } = await db.query<Row>(`SELECT * FROM questions WHERE status <> 'pending' ORDER BY category, id`);
  return rows.map(toQuestion);
}

export async function getAdmin(db: Queryable, id: string): Promise<AdminQuestion | null> {
  const { rows } = await db.query<Row>('SELECT * FROM questions WHERE id = $1', [id]);
  return rows[0] ? toAdmin(rows[0]) : null;
}

export async function insertQuestion(
  db: Queryable,
  input: QuestionInput,
  source: QuestionSource,
  status: QuestionStatus,
): Promise<string> {
  const id = input.id ?? questionId(input.category, input.prompt);
  try {
    await db.query(
      `INSERT INTO questions (id, category, difficulty, prompt, prompt_key, explanation, answers, status, source)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)`,
      [id, input.category, input.difficulty, input.prompt, normalize(input.prompt), input.explanation, JSON.stringify(input.answers), status, source],
    );
  } catch (err) {
    if (isUniqueViolation(err)) throw new DuplicateQuestionError(input.prompt);
    throw err;
  }
  await db.query('DELETE FROM deleted_questions WHERE id = $1', [id]);
  return id;
}

export async function updateQuestion(
  db: Queryable,
  id: string,
  input: QuestionInput,
  options: { status?: QuestionStatus; source?: QuestionSource } = {},
): Promise<boolean> {
  try {
    const { rows } = await db.query(
      `UPDATE questions SET category = $2, difficulty = $3, prompt = $4, prompt_key = $5, explanation = $6,
              answers = $7::jsonb, status = COALESCE($8, status), source = $9, updated_at = now()
        WHERE id = $1 RETURNING id`,
      [id, input.category, input.difficulty, input.prompt, normalize(input.prompt), input.explanation, JSON.stringify(input.answers), options.status ?? null, options.source ?? 'admin'],
    );
    return rows.length > 0;
  } catch (err) {
    if (isUniqueViolation(err)) throw new DuplicateQuestionError(input.prompt);
    throw err;
  }
}

export async function setStatus(db: Queryable, id: string, status: QuestionStatus): Promise<boolean> {
  const { rows } = await db.query('UPDATE questions SET status = $2, updated_at = now() WHERE id = $1 RETURNING id', [id, status]);
  return rows.length > 0;
}

export async function deleteQuestion(db: Db, id: string): Promise<boolean> {
  return db.tx(async (tx) => {
    const { rows } = await tx.query('DELETE FROM questions WHERE id = $1 RETURNING id', [id]);
    if (rows.length === 0) return false;
    await tx.query('INSERT INTO deleted_questions (id) VALUES ($1) ON CONFLICT DO NOTHING', [id]);
    await tx.query(`UPDATE question_reports SET status = 'resolved', resolved_at = now() WHERE question_id = $1 AND status = 'open'`, [id]);
    return true;
  });
}

export async function findIdByPrompt(db: Queryable, prompt: string): Promise<string | null> {
  const { rows } = await db.query<{ id: string }>('SELECT id FROM questions WHERE prompt_key = $1', [normalize(prompt)]);
  return rows[0]?.id ?? null;
}

export async function listPrompts(db: Queryable, category?: CategorySlug): Promise<string[]> {
  const { rows } = await db.query<{ prompt: string }>(
    'SELECT prompt FROM questions WHERE $1::text IS NULL OR category = $1 ORDER BY prompt',
    [category ?? null],
  );
  return rows.map((r) => r.prompt);
}
