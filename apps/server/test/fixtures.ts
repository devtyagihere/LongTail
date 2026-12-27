import type { Question, TierId } from '@longtail/shared';
import { CATEGORY_SLUGS } from '@longtail/shared';
import { vi } from 'vitest';
import type { ManagerDeps } from '../src/game/manager';
import { SeenTracker } from '../src/game/seen';
import type { FinishedMatch, Profile } from '../src/game/types';
import { QuestionBank } from '../src/questions/bank';

/** One answer per tier, the same in every question, so tests can answer any of them. */
export const WORDS: Record<TierId, string> = {
  1: 'Apple',
  2: 'Banana',
  3: 'Cherry',
  4: 'Damson',
  5: 'Elderberry',
  6: 'Feijoa',
};

export function question(n: number, overrides: Partial<Question> = {}): Question {
  return {
    id: `test-${n}`,
    category: CATEGORY_SLUGS[n % CATEGORY_SLUGS.length]!,
    difficulty: (['easy', 'medium', 'hard'] as const)[n % 3]!,
    prompt: `Name a test fruit number ${n}`,
    explanation: 'A question used only by the tests.',
    answers: ([1, 2, 3, 4, 5, 6] as TierId[]).map((tier) => ({ answer: WORDS[tier], aliases: [], tier })),
    ...overrides,
  };
}

export const questions = (count: number): Question[] => Array.from({ length: count }, (_, i) => question(i));

export function profile(id: string): Profile {
  return { id, name: id[0]!.toUpperCase() + id.slice(1), avatar: { shape: 'orbit', color: '#ff5a36' } };
}

export function fakeDeps(bank = new QuestionBank(questions(60))) {
  const sent: { socket: string; event: string; payload: any }[] = [];
  const matches: FinishedMatch[] = [];
  const deps: ManagerDeps = {
    bank,
    seen: new SeenTracker(),
    send: (socket, event, payload) => void sent.push({ socket, event, payload: structuredClone(payload) }),
    record: vi.fn(async (match: FinishedMatch) => {
      matches.push(structuredClone(match));
      return { matchId: `match-${matches.length}`, unlocked: new Map(), personalBests: new Set<string>() };
    }),
    recentQuestionIds: async () => [],
    openDaily: async () => {
      throw new Error('not used');
    },
  };
  /** The latest state a socket was sent. */
  const state = (socket: string) => [...sent].reverse().find((m) => m.socket === socket && m.event === 'room:state')?.payload;
  return { deps, sent, matches, state };
}
