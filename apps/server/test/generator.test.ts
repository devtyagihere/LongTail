import { describe, expect, it } from 'vitest';
import { createGenerator } from '../src/services/generator';

const draft = (prompt: string, answers: string[]) => ({
  prompt,
  explanation: 'An explanation long enough to pass.',
  answers: answers.map((answer, i) => ({ answer, aliases: [], tier: (i % 6) + 1 })),
});

/** Stands in for the API: the first call writes, the second fact-checks. */
function fakeClient(replies: object[], requests: any[] = []) {
  return {
    beta: {
      messages: {
        stream: (params: unknown) => {
          requests.push(params);
          const reply = replies[requests.length - 1];
          return { finalMessage: async () => reply };
        },
      },
    },
  } as never;
}
const ok = (parsed_output: object) => ({ stop_reason: 'end_turn', parsed_output });
const request = { category: 'science' as const, difficulty: 'easy' as const, count: 4, existingPrompts: ['Name a noble gas'] };
const review = (index: number, extra: object = {}) => ({
  index,
  promptIsUnambiguous: true,
  explanationIsAccurate: true,
  wrongAnswers: [],
  problem: '',
  ...extra,
});

describe('question generator', () => {
  it('leaves each draft with a single top-tier answer', async () => {
    const twelve = draft('Name a test word', ['A1', 'B2', 'C3', 'D4', 'E5', 'F6', 'G7', 'H8', 'J9', 'K10', 'L11', 'M12']);
    const client = fakeClient([ok({ questions: [twelve] }), ok({ reviews: [review(0)] })]);
    const result = await createGenerator({ apiKey: 'test', model: 'claude-opus-5-6', client }).generate(request);
    const tiers = result.accepted[0]!.answers.map((a) => a.tier);
    expect(tiers.filter((t) => t === 6)).toHaveLength(1);
    expect(tiers[5]).toBe(6);
    expect(tiers[11]).toBe(5);
  });

  it('filters drafts before and after the fact-check', async () => {
    const requests: any[] = [];
    const client = fakeClient(
      [
        ok({
          questions: [
            draft('Name a bright planet', ['Venus', 'Jupiter', 'Mars', 'Saturn', 'Mercury', 'Pluto']),
            draft('Name a noble gas', ['Neon', 'Argon', 'Krypton', 'Xenon', 'Radon']),
            draft('Name a short list', ['One', 'Two']),
            draft('Name a disputed thing', ['A1', 'B2', 'C3', 'D4', 'E5']),
          ],
        }),
        ok({ reviews: [review(0, { wrongAnswers: ['pluto'] }), review(1, { wrongAnswers: ['A1', 'B2', 'C3'] })] }),
      ],
      requests,
    );
    const generator = createGenerator({ apiKey: 'test', model: 'claude-opus-5-6', client });
    const result = await generator.generate(request);

    expect(result.accepted.map((q) => q.prompt)).toEqual(['Name a bright planet']);
    expect(result.accepted[0]!.answers.map((a) => a.answer)).not.toContain('Pluto');
    expect(result.accepted[0]).toMatchObject({ category: 'science', difficulty: 'easy' });
    expect(result.rejected.map((r) => r.prompt).sort()).toEqual(['Name a disputed thing', 'Name a noble gas', 'Name a short list']);
    expect(requests).toHaveLength(2);
    expect(requests[0]).toMatchObject({ model: 'claude-opus-5-6', fallbacks: 'default', output_config: { effort: 'medium' } });
    expect(requests[0].messages[0].content).toContain('Name a noble gas');
  });

  it('fails cleanly when the model declines', async () => {
    const client = fakeClient([{ stop_reason: 'refusal', parsed_output: null }]);
    const generator = createGenerator({ apiKey: 'test', model: 'claude-opus-5-6', client });
    await expect(generator.generate(request)).rejects.toThrow('refusal');
  });

  it('retries once if the output did not match the schema', async () => {
    const requests: any[] = [];
    const failed = { stop_reason: 'schema_enforcement_failed' };
    const client = fakeClient([failed, ok({ questions: [] })], requests);
    const generator = createGenerator({ apiKey: 'test', model: 'claude-opus-5-6', client });
    expect(await generator.generate(request)).toEqual({ accepted: [], rejected: [] });
    expect(requests).toHaveLength(2);
  });
});
