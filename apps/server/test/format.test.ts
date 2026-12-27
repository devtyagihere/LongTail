import { describe, expect, it } from 'vitest';
import { parseQuestionsCsv, parseQuestionsJson, toBankJson, toCsv } from '../src/questions/format';

const tiered = {
  category: 'geography',
  difficulty: 'easy',
  prompt: 'Name a Baltic state',
  explanation: 'There are three Baltic states.',
  tiers: { '1': ['Estonia'], '3': ['Latvia'], '6': ['Lithuania|Lietuva'] },
};

describe('imports and exports', () => {
  it('reads the tiered JSON format', () => {
    const out = parseQuestionsJson(JSON.stringify({ questions: [tiered] }));
    expect(out.errors).toEqual([]);
    expect(out.items[0]!.question.answers).toContainEqual({ answer: 'Lithuania', aliases: ['Lietuva'], tier: 6 });
  });

  it('reads classic one-answer questions', () => {
    const out = parseQuestionsJson(
      JSON.stringify([
        {
          category: 'Science & Technology',
          difficulty: 'hard',
          question: 'Which element has the symbol W?',
          correct_answer: 'Tungsten',
          alternatives: ['Wolfram'],
          explanation: 'W comes from the name wolfram.',
        },
      ]),
    );
    expect(out.errors).toEqual([]);
    expect(out.items[0]!.question).toMatchObject({
      category: 'science',
      answers: [{ answer: 'Tungsten', aliases: ['Wolfram'], tier: 5 }],
    });
  });

  it('reads both CSV layouts', () => {
    const long = parseQuestionsCsv(
      'category,difficulty,prompt,explanation,answer,aliases,tier\n' +
        'geography,easy,Name a Baltic state,"Three states, in the north.",Estonia,,1\n' +
        'geography,easy,Name a Baltic state,,Lithuania,Lietuva,6\n',
    );
    expect(long.errors).toEqual([]);
    expect(long.items[0]!.question.answers).toHaveLength(2);

    const wide = parseQuestionsCsv(
      'category,prompt,explanation,tier1,tier4\nsports,Name a tennis stroke,Strokes of tennis.,Serve;Forehand,Lob|Lobbed shot\n',
    );
    expect(wide.errors).toEqual([]);
    expect(wide.items[0]!.question.answers.map((a) => [a.answer, a.tier])).toEqual([
      ['Serve', 1],
      ['Forehand', 1],
      ['Lob', 4],
    ]);
  });

  it('reports bad rows and keeps the good ones', () => {
    const out = parseQuestionsJson(
      JSON.stringify([tiered, { ...tiered, category: 'cooking' }, { ...tiered, tiers: {} }, { ...tiered, tiers: { '1': ['A', 'a'] } }]),
    );
    expect(out.items).toHaveLength(1);
    expect(out.errors.map((e) => e.row)).toEqual([2, 3, 4]);
    expect(parseQuestionsJson('{oops').errors[0]!.message).toContain('Not valid JSON');
  });

  it('round-trips through its own exports', () => {
    const question = { id: 'geo-baltic', ...parseQuestionsJson(JSON.stringify([tiered])).items[0]!.question };
    for (const parsed of [parseQuestionsJson(toBankJson([question])), parseQuestionsCsv(toCsv([question]))]) {
      expect(parsed.errors).toEqual([]);
      expect(parsed.items[0]!.question).toMatchObject({ id: 'geo-baltic', answers: question.answers });
    }
  });

  it('defuses spreadsheet formulas in CSV exports', () => {
    const question = {
      id: 'x-formula',
      category: 'logic' as const,
      difficulty: 'easy' as const,
      prompt: '=HYPERLINK("http://example.com")',
      explanation: 'Should not execute.',
      answers: [{ answer: '+1', aliases: [], tier: 1 as const }],
    };
    expect(toCsv([question])).toContain(`"'=HYPERLINK`);
  });
});
