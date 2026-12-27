import type { AdminReport, ReportInput } from '@longtail/shared';
import type { Queryable } from '../db/client';

export async function createReport(db: Queryable, userId: string, input: ReportInput): Promise<'created' | 'duplicate'> {
  const { rows } = await db.query(
    `INSERT INTO question_reports (question_id, user_id, reason, answer_text, note)
     VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING RETURNING id`,
    [input.questionId, userId, input.reason, input.answerText || null, input.note || null],
  );
  return rows.length > 0 ? 'created' : 'duplicate';
}

export async function listReports(db: Queryable, status: AdminReport['status']): Promise<AdminReport[]> {
  const { rows } = await db.query<Omit<AdminReport, 'createdAt'> & { createdAt: Date | string }>(
    `SELECT r.id, r.question_id AS "questionId", COALESCE(q.prompt, '(deleted question)') AS prompt, r.reason,
            r.answer_text AS "answerText", r.note, r.status, r.created_at AS "createdAt",
            COALESCE(u.name, 'deleted user') AS reporter
       FROM question_reports r
       LEFT JOIN questions q ON q.id = r.question_id
       LEFT JOIN users u ON u.id = r.user_id
      WHERE r.status = $1
      ORDER BY r.created_at DESC LIMIT 200`,
    [status],
  );
  return rows.map((r) => ({ ...r, createdAt: new Date(r.createdAt).toISOString() }));
}

export async function setReportStatus(db: Queryable, id: number, status: AdminReport['status']): Promise<boolean> {
  const { rows } = await db.query(
    `UPDATE question_reports SET status = $2, resolved_at = CASE WHEN $2 = 'open' THEN NULL ELSE now() END
      WHERE id = $1 RETURNING id`,
    [id, status],
  );
  return rows.length > 0;
}

export async function adminCounts(db: Queryable) {
  const { rows } = await db.query<{ published: number; pending: number; retired: number; reports: number; users: number; matches: number }>(
    `SELECT (SELECT count(*)::int FROM questions WHERE status = 'published') AS published,
            (SELECT count(*)::int FROM questions WHERE status = 'pending') AS pending,
            (SELECT count(*)::int FROM questions WHERE status = 'retired') AS retired,
            (SELECT count(*)::int FROM question_reports WHERE status = 'open') AS reports,
            (SELECT count(*)::int FROM users) AS users,
            (SELECT count(*)::int FROM matches) AS matches`,
  );
  return rows[0]!;
}
