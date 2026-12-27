import { CATEGORY_SLUGS, DIFFICULTIES, questionInputSchema } from '@longtail/shared';
import express, { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db/client';
import type { QuestionBank } from '../questions/bank';
import { toBankJson, toCsv } from '../questions/format';
import { findDuplicateAnswers } from '../questions/match';
import {
  deleteQuestion,
  DuplicateQuestionError,
  getAdmin,
  insertQuestion,
  listAdmin,
  listForExport,
  listPrompts,
  loadPublished,
  setStatus,
  updateQuestion,
} from '../repositories/questions';
import { adminCounts, listReports, setReportStatus } from '../repositories/reports';
import type { QuestionGenerator } from '../services/generator';
import { importQuestions } from '../services/import';
import { HttpError, limiter, read, requireAdmin } from './middleware';

const STATUSES = ['published', 'pending', 'retired'] as const;

const listSchema = z.object({
  search: z.string().max(100).optional(),
  category: z.enum(CATEGORY_SLUGS).optional(),
  difficulty: z.enum(DIFFICULTIES).optional(),
  status: z.enum(STATUSES).optional(),
  source: z.enum(['core', 'import', 'admin', 'ai']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

const importSchema = z.object({
  format: z.enum(['json', 'csv']),
  content: z.string().min(2).max(6_000_000),
  dryRun: z.boolean().default(false),
  updateExisting: z.boolean().default(false),
});

const generateSchema = z.object({
  category: z.enum(CATEGORY_SLUGS),
  difficulty: z.enum(DIFFICULTIES),
  count: z.number().int().min(1).max(10),
  topic: z.string().trim().max(120).optional(),
});

export function adminRoutes(deps: {
  db: Db;
  bank: QuestionBank;
  adminToken: string | null;
  generator: QuestionGenerator | null;
}): Router {
  const { db, bank, generator } = deps;
  const router = Router();
  router.use(limiter(600, 5), requireAdmin(deps.adminToken));
  // Imports can be large; everything else uses the app-wide limit.
  router.use(express.json({ limit: '8mb' }));

  const reload = async () => bank.load(await loadPublished(db));

  const readQuestion = (body: unknown) => {
    const question = read(questionInputSchema, body);
    const duplicates = findDuplicateAnswers(question.answers);
    if (duplicates.length > 0) throw new HttpError(400, duplicates[0]!);
    return question;
  };

  const conflictAware = async <T>(work: () => Promise<T>): Promise<T> => {
    try {
      return await work();
    } catch (err) {
      if (err instanceof DuplicateQuestionError) throw new HttpError(409, err.message);
      throw err;
    }
  };

  router.get('/overview', async (_req, res) => {
    res.json({ ...(await adminCounts(db)), generator: generator !== null });
  });

  router.get('/questions', async (req, res) => {
    res.json(await listAdmin(db, read(listSchema, req.query)));
  });

  router.get('/questions/:id', async (req, res) => {
    const question = await getAdmin(db, req.params.id);
    if (!question) throw new HttpError(404, 'Question not found.');
    res.json(question);
  });

  router.post('/questions', async (req, res) => {
    const input = readQuestion(req.body);
    if (input.id && (await getAdmin(db, input.id))) throw new HttpError(409, 'That id is taken.');
    const id = await conflictAware(() => insertQuestion(db, input, 'admin', 'published'));
    await reload();
    res.status(201).json(await getAdmin(db, id));
  });

  router.put('/questions/:id', async (req, res) => {
    const input = readQuestion(req.body);
    const found = await conflictAware(() => updateQuestion(db, req.params.id, input));
    if (!found) throw new HttpError(404, 'Question not found.');
    await reload();
    res.json(await getAdmin(db, req.params.id));
  });

  router.patch('/questions/:id/status', async (req, res) => {
    const { status } = read(z.object({ status: z.enum(STATUSES) }), req.body);
    if (!(await setStatus(db, req.params.id, status))) throw new HttpError(404, 'Question not found.');
    await reload();
    res.json(await getAdmin(db, req.params.id));
  });

  router.delete('/questions/:id', async (req, res) => {
    if (!(await deleteQuestion(db, req.params.id))) throw new HttpError(404, 'Question not found.');
    await reload();
    res.status(204).end();
  });

  router.post('/import', async (req, res) => {
    const options = read(importSchema, req.body);
    const report = await importQuestions(db, options);
    if (!options.dryRun) await reload();
    res.json(report);
  });

  router.get('/export', async (req, res) => {
    const { format } = read(z.object({ format: z.enum(['json', 'csv']).default('json') }), req.query);
    const questions = await listForExport(db);
    res.setHeader('Content-Disposition', `attachment; filename="longtail-questions.${format}"`);
    res.type(format === 'csv' ? 'text/csv' : 'application/json');
    res.send(format === 'csv' ? toCsv(questions) : toBankJson(questions));
  });

  router.get('/reports', async (req, res) => {
    const { status } = read(z.object({ status: z.enum(['open', 'resolved', 'dismissed']).default('open') }), req.query);
    res.json(await listReports(db, status));
  });

  router.patch('/reports/:id', async (req, res) => {
    const id = read(z.coerce.number().int().positive(), req.params.id);
    const { status } = read(z.object({ status: z.enum(['open', 'resolved', 'dismissed']) }), req.body);
    if (!(await setReportStatus(db, id, status))) throw new HttpError(404, 'Report not found.');
    res.status(204).end();
  });

  router.post('/generate', async (req, res) => {
    if (!generator) throw new HttpError(503, 'Question generation is off. Set ANTHROPIC_API_KEY on the server.');
    const request = read(generateSchema, req.body);
    let batch;
    try {
      batch = await generator.generate({ ...request, existingPrompts: await listPrompts(db, request.category) });
    } catch (err) {
      console.error('[generator]', err);
      throw new HttpError(502, `Generation failed: ${(err as Error).message}`);
    }
    const saved: string[] = [];
    for (const question of batch.accepted) {
      try {
        // Never published directly: a person approves each one.
        saved.push(await insertQuestion(db, question, 'ai', 'pending'));
      } catch (err) {
        batch.rejected.push({ prompt: question.prompt, reason: (err as Error).message });
      }
    }
    res.json({ saved: saved.length, rejected: batch.rejected });
  });

  return router;
}
