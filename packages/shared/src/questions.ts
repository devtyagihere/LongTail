import { z } from 'zod';
import { CATEGORY_SLUGS, DIFFICULTIES } from './categories';
import type { TierId } from './tiers';

export const answerSchema = z.object({
  answer: z.string().trim().min(1).max(80),
  aliases: z.array(z.string().trim().min(1).max(80)).max(40).default([]),
  tier: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6)]),
});

export const questionIdSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{2,95}$/, 'Use lowercase letters, numbers and dashes');

export const questionInputSchema = z.object({
  id: questionIdSchema.optional(),
  category: z.enum(CATEGORY_SLUGS),
  difficulty: z.enum(DIFFICULTIES),
  prompt: z.string().trim().min(8).max(200),
  explanation: z.string().trim().min(8).max(600),
  answers: z.array(answerSchema).min(1).max(400),
});

export type QuestionInput = z.infer<typeof questionInputSchema>;

export interface AnswerEntry {
  answer: string;
  aliases: string[];
  tier: TierId;
}

export interface Question {
  id: string;
  category: (typeof CATEGORY_SLUGS)[number];
  difficulty: (typeof DIFFICULTIES)[number];
  prompt: string;
  explanation: string;
  answers: AnswerEntry[];
}

export type QuestionStatus = 'published' | 'pending' | 'retired';
export type QuestionSource = 'core' | 'import' | 'admin' | 'ai';

export interface AdminQuestion extends Question {
  status: QuestionStatus;
  source: QuestionSource;
  timesAsked: number;
  timesAnswered: number;
  updatedAt: string;
}

export interface ImportReport {
  dryRun: boolean;
  total: number;
  created: number;
  updated: number;
  skipped: number;
  errors: { row: number; message: string }[];
}
