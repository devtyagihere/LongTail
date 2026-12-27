'use client';

import { CATEGORIES, DIFFICULTIES, type CategorySlug, type Difficulty } from '@longtail/shared';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Field, inputClass, Stepper } from '@/components/ui/Field';
import type { AdminCall } from './adminApi';

interface Outcome {
  saved: number;
  rejected: { prompt: string; reason: string }[];
}

export function GeneratePanel({ call, onChanged, review }: { call: AdminCall; onChanged: () => void; review: () => void }) {
  const [category, setCategory] = useState<CategorySlug>('general');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [count, setCount] = useState(5);
  const [topic, setTopic] = useState('');
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setOutcome(null);
    try {
      setOutcome(await call<Outcome>('/generate', { body: { category, difficulty, count, ...(topic.trim() ? { topic: topic.trim() } : {}) } }));
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="max-w-xl space-y-4">
      <p className="text-mute">
        Claude drafts questions, a second pass fact-checks them, and survivors wait in the review queue. Nothing is published
        until you approve it. Each run is billed to your API account.
      </p>
      <Field label="Category">
        <select className={inputClass} value={category} onChange={(e) => setCategory(e.target.value as CategorySlug)}>
          {CATEGORIES.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Difficulty">
        <select className={inputClass} value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)}>
          {DIFFICULTIES.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </Field>
      <Field group label="How many">
        <Stepper label="How many" value={count} min={1} max={10} onChange={setCount} />
      </Field>
      <Field label="Theme" hint="optional">
        <input className={inputClass} value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={120} placeholder="e.g. space exploration" />
      </Field>
      <Button type="submit" busy={busy}>
        Generate
      </Button>
      {busy && <p className="label blink">Writing and checking. This can take a minute or two.</p>}
      {error && (
        <p className="text-bad" role="alert">
          {error}
        </p>
      )}
      {outcome && (
        <div className="border-y border-line py-3" role="status">
          <p>
            <strong>{outcome.saved}</strong> waiting for review, {outcome.rejected.length} rejected.{' '}
            {outcome.saved > 0 && (
              <button type="button" onClick={review} className="underline underline-offset-4">
                Review now
              </button>
            )}
          </p>
          <ul className="mt-2 text-sm text-mute">
            {outcome.rejected.map((r, i) => (
              <li key={i}>
                {r.prompt}: {r.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
    </form>
  );
}
