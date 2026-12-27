import type { ImportReport } from '@longtail/shared';
import type { Queryable } from '../db/client';
import { parseQuestionsCsv, parseQuestionsJson } from '../questions/format';
import { normalize } from '../questions/normalize';
import { findIdByPrompt, getAdmin, insertQuestion, updateQuestion } from '../repositories/questions';

export interface ImportOptions {
  format: 'json' | 'csv';
  content: string;
  /** Report what would happen without writing anything. */
  dryRun: boolean;
  /** Replace questions that already exist instead of skipping them. */
  updateExisting: boolean;
}

export async function importQuestions(db: Queryable, options: ImportOptions): Promise<ImportReport> {
  const parsed = options.format === 'csv' ? parseQuestionsCsv(options.content) : parseQuestionsJson(options.content);
  const report: ImportReport = {
    dryRun: options.dryRun,
    total: parsed.total,
    created: 0,
    updated: 0,
    skipped: 0,
    errors: [...parsed.errors],
  };
  const inFile = new Set<string>();

  for (const { row, question } of parsed.items) {
    const key = normalize(question.prompt);
    if (inFile.has(key)) {
      report.errors.push({ row, message: 'This prompt appears twice in the file.' });
      continue;
    }
    inFile.add(key);
    try {
      const byId = question.id ? await getAdmin(db, question.id) : null;
      const existing = byId?.id ?? (await findIdByPrompt(db, question.prompt));
      if (existing) {
        if (!options.updateExisting) {
          report.skipped += 1;
          continue;
        }
        if (!options.dryRun) await updateQuestion(db, existing, question, { source: 'import' });
        report.updated += 1;
      } else {
        if (!options.dryRun) await insertQuestion(db, question, 'import', 'published');
        report.created += 1;
      }
    } catch (err) {
      report.errors.push({ row, message: (err as Error).message });
    }
  }
  return report;
}
