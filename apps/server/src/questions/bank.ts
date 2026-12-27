import type { CategorySlug, Question } from '@longtail/shared';
import { answerForms, buildIndex, matchAnswer, type MatchIndex } from './match';
import { normalize, squash } from './normalize';

/** In-memory copy of the published questions. Reloaded after every admin change. */
export class QuestionBank {
  private byId = new Map<string, Question>();
  private list: Question[] = [];
  private known = new Set<string>();
  private indexes = new WeakMap<Question, MatchIndex>();

  constructor(questions: Question[] = []) {
    this.load(questions);
  }

  load(questions: Question[]): void {
    this.list = questions;
    this.byId = new Map(questions.map((q) => [q.id, q]));
    this.known = new Set();
    for (const q of questions) {
      for (const entry of q.answers) {
        for (const form of answerForms(entry)) this.known.add(squash(normalize(form)));
      }
    }
  }

  get size(): number {
    return this.list.length;
  }

  all(): readonly Question[] {
    return this.list;
  }

  get(id: string): Question | undefined {
    return this.byId.get(id);
  }

  categoryCounts(): Partial<Record<CategorySlug, number>> {
    const out: Partial<Record<CategorySlug, number>> = {};
    for (const q of this.list) out[q.category] = (out[q.category] ?? 0) + 1;
    return out;
  }

  /** Matches against the question object in play, even if the bank was reloaded since. */
  match(question: Question, input: string): number | null {
    let index = this.indexes.get(question);
    if (!index) {
      index = buildIndex(question);
      this.indexes.set(question, index);
    }
    return matchAnswer(index, input, (s) => this.known.has(s));
  }
}
