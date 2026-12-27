import { createHash } from 'node:crypto';
import type { Db } from '../db/client';
import type { QuestionBank } from '../questions/bank';
import { pickQuestions, seededRng } from '../questions/selection';
import { DAILY_ROUNDS, dailyNumber, dayKey, getChallenge, getEntry, saveEntry, standing } from '../repositories/daily';
import type { DailyOpening } from './manager';

export function dailyPicker(bank: QuestionBank, secret: string, day: string) {
  const seed = createHash('sha256').update(`${secret}:${day}`).digest().readUInt32BE(0);
  return (recentlyUsed: Set<string>) =>
    pickQuestions(bank.all(), {
      count: DAILY_ROUNDS,
      categories: [],
      difficulty: 'mixed',
      exclude: recentlyUsed,
      minAnswers: 4,
      rng: seededRng(seed),
    });
}

export async function openDaily(db: Db, bank: QuestionBank, secret: string, userId: string): Promise<DailyOpening> {
  const day = dayKey();
  const questions = await getChallenge(db, day, dailyPicker(bank, secret, day));
  const entry = await getEntry(db, day, userId);
  // Writes go out one after another, so an older save can never overwrite a newer one.
  let queue: Promise<unknown> = Promise.resolve();

  return {
    completed: entry?.completed ?? false,
    questions,
    session: {
      date: day,
      number: dailyNumber(day),
      saved: entry?.rounds ?? [],
      save(rounds, completed) {
        const copy = rounds.map((r) => ({ ...r }));
        const write = queue.then(() => saveEntry(db, day, userId, copy, completed));
        queue = write.catch(() => {});
        return write;
      },
      async standing(id) {
        await queue;
        return standing(db, day, id);
      },
    },
  };
}
