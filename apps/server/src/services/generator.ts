/**
 * Optional question writer backed by the Claude API.
 *
 * Nothing it produces is published automatically. Each candidate goes through:
 *   1. structured output, so the shape is fixed;
 *   2. the same schema and duplicate-answer rules as imports;
 *   3. a duplicate-prompt check against the bank;
 *   4. an independent fact-check request that removes doubtful answers;
 *   5. a person approving it in the admin panel.
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import {
  categoryName,
  questionInputSchema,
  type AnswerEntry,
  type CategorySlug,
  type Difficulty,
  type QuestionInput,
} from '@longtail/shared';
import { z } from 'zod';
import { findDuplicateAnswers } from '../questions/match';
import { normalize, squash } from '../questions/normalize';

export interface GenerateRequest {
  category: CategorySlug;
  difficulty: Difficulty;
  count: number;
  topic?: string;
  existingPrompts: string[];
}

export interface GenerateResult {
  accepted: QuestionInput[];
  rejected: { prompt: string; reason: string }[];
}

export interface QuestionGenerator {
  generate(request: GenerateRequest): Promise<GenerateResult>;
}

const MIN_ANSWERS = 5;

const draftSchema = z.object({
  questions: z.array(
    z.object({
      prompt: z.string(),
      explanation: z.string(),
      answers: z.array(
        z.object({
          answer: z.string(),
          aliases: z.array(z.string()),
          tier: z.number().int().describe('Rarity from 1 (everyone says it) to 6 (very few would)'),
        }),
      ),
    }),
  ),
});

const reviewSchema = z.object({
  reviews: z.array(
    z.object({
      index: z.number().int(),
      promptIsUnambiguous: z.boolean(),
      explanationIsAccurate: z.boolean(),
      wrongAnswers: z.array(z.string()).describe('Listed answers that do not satisfy the prompt, or are doubtful'),
      problem: z.string().describe('Why it should not be published, or an empty string'),
    }),
  ),
});

const WRITER = `You write prompts for Longtail, a trivia game. Each prompt asks the player to name one thing that fits ("Name a country that borders France"). Many answers are valid, and rarer ones score more.

Rules for every question:
- The set of valid answers must be closed or clearly bounded, so a player is never wrongly rejected. List it as completely as you can.
- Every listed answer must be verifiably true. Leave out anything you are not sure of.
- Avoid facts that change over time, or state a cutoff year in the prompt.
- The prompt starts with "Name", is under 140 characters and can be understood on its own.
- The explanation is one or two plain sentences of real information.
- Give at least ${MIN_ANSWERS} answers. Spread tiers: 1 the obvious ones, 2 picks that feel clever but are common, 3 solid, 4 scarce, 5 deep knowledge, 6 exactly one answer: the most satisfying rare one to land.
- Aliases are alternative names and spellings a player might type. No two answers may share a name.`;

const CHECKER = `You are a meticulous fact-checker for a trivia game. You did not write these questions; assume each may contain mistakes. For every question, check each listed answer against the prompt independently. Report any answer that is false, outdated, disputed or only loosely fits. Judge whether the prompt is unambiguous and the explanation accurate.`;

interface Options {
  apiKey: string;
  model: string;
  /** Replaceable for tests. */
  client?: Pick<Anthropic, 'beta'>;
}

/** Only the first top-tier answer keeps that tier; a reviewer can change the choice. */
function oneTopAnswer(answers: AnswerEntry[]): AnswerEntry[] {
  const top = answers.findIndex((a) => a.tier === 6);
  return answers.map((a, i) => (a.tier === 6 && i !== top ? { ...a, tier: 5 as const } : a));
}

export function createGenerator({ apiKey, model, client = new Anthropic({ apiKey }) }: Options): QuestionGenerator {
  async function ask<T extends z.ZodType>(
    system: string,
    content: string,
    schema: T,
    effort: 'medium' | 'high',
  ): Promise<z.infer<T>> {
    for (let attempt = 1; ; attempt++) {
      let message;
      try {
        // Streamed so long batches cannot hit an HTTP timeout.
        message = await client.beta.messages
          .stream({
            model,
            max_tokens: 32_000,
            system,
            messages: [{ role: 'user', content }],
            output_config: { effort, format: betaZodOutputFormat(schema) },
            // A declined request is retried on Anthropic's recommended fallback model.
            betas: ['server-side-fallback-2026-07-01'],
            fallbacks: 'default',
          })
          .finalMessage();
      } catch (err) {
        if (err instanceof Anthropic.AuthenticationError) throw new Error('The Anthropic API key was rejected.');
        if (err instanceof Anthropic.RateLimitError) throw new Error('Rate limited by the API. Try again shortly.');
        if (err instanceof Anthropic.APIError) throw new Error(`The API returned an error (${err.status ?? 'network'}).`);
        throw err;
      }
      if (message.stop_reason === 'end_turn' && message.parsed_output) return message.parsed_output as z.infer<T>;
      // Worth one more try; anything else would only repeat itself.
      if (message.stop_reason === 'schema_enforcement_failed' && attempt === 1) continue;
      throw new Error(`The model did not return usable output (${message.stop_reason}).`);
    }
  }

  return {
    async generate(request) {
      const rejected: GenerateResult['rejected'] = [];
      const draft = await ask(
        WRITER,
        [
          `Write ${request.count} ${request.difficulty} questions for the category "${categoryName(request.category)}".`,
          request.topic ? `Theme: ${request.topic}` : '',
          request.existingPrompts.length
            ? `These prompts already exist. Do not repeat or rephrase them:\n${request.existingPrompts.join('\n')}`
            : '',
        ]
          .filter(Boolean)
          .join('\n\n'),
        draftSchema,
        'medium',
      );

      const known = request.existingPrompts.map(words);
      const candidates: QuestionInput[] = [];
      for (const item of draft.questions.slice(0, request.count)) {
        const reject = (reason: string) => rejected.push({ prompt: item.prompt, reason });
        const parsed = questionInputSchema.safeParse({
          ...item,
          category: request.category,
          difficulty: request.difficulty,
        });
        if (!parsed.success) {
          reject(`Invalid: ${parsed.error.issues[0]?.path.join('.')} ${parsed.error.issues[0]?.message}`);
          continue;
        }
        const question = parsed.data;
        const mine = words(question.prompt);
        if (known.some((other) => similarity(mine, other) >= 0.85)) reject('Too close to an existing prompt');
        else if (findDuplicateAnswers(question.answers).length > 0) reject(findDuplicateAnswers(question.answers)[0]!);
        else if (question.answers.length < MIN_ANSWERS) reject(`Fewer than ${MIN_ANSWERS} answers`);
        else if (leaks(question)) reject('The prompt gives away an answer');
        else {
          candidates.push(question);
          known.push(mine);
        }
      }
      if (candidates.length === 0) return { accepted: [], rejected };

      const { reviews } = await ask(
        CHECKER,
        `Check these questions. Use the index given.\n\n${JSON.stringify(
          candidates.map((q, index) => ({
            index,
            prompt: q.prompt,
            explanation: q.explanation,
            answers: q.answers.map((a) => a.answer),
          })),
          null,
          1,
        )}`,
        reviewSchema,
        'high',
      );

      const accepted: QuestionInput[] = [];
      candidates.forEach((question, index) => {
        const reject = (reason: string) => rejected.push({ prompt: question.prompt, reason });
        const review = reviews.find((r) => r.index === index);
        if (!review) return reject('The fact-check did not cover it');
        if (!review.promptIsUnambiguous) return reject(review.problem || 'Ambiguous prompt');
        if (!review.explanationIsAccurate) return reject(review.problem || 'Inaccurate explanation');
        const wrong = new Set(review.wrongAnswers.map((a) => squash(normalize(a))));
        const answers = question.answers.filter((a) => !wrong.has(squash(normalize(a.answer))));
        // Many wrong answers suggest the rest cannot be trusted either.
        if (answers.length < MIN_ANSWERS || answers.length < question.answers.length * 0.7) {
          return reject(review.problem || 'Too many answers failed the fact-check');
        }
        accepted.push({ ...question, answers: oneTopAnswer(answers) });
      });
      return { accepted, rejected };
    },
  };
}

const words = (prompt: string) => new Set(normalize(prompt).split(' ').filter(Boolean));

/** Shared words over all words (Jaccard). */
function similarity(a: Set<string>, b: Set<string>): number {
  let shared = 0;
  for (const word of a) if (b.has(word)) shared += 1;
  return shared / (a.size + b.size - shared || 1);
}

function leaks(question: QuestionInput): boolean {
  const prompt = ` ${normalize(question.prompt)} `;
  return question.answers.some((a) => {
    const form = normalize(a.answer);
    return form.length > 3 && prompt.includes(` ${form} `);
  });
}
