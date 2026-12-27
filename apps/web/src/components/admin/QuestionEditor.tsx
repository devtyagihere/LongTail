'use client';

import { CATEGORIES, DIFFICULTIES, TIERS, type AdminQuestion, type CategorySlug, type Difficulty, type QuestionInput, type TierId } from '@longtail/shared';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Field, inputClass } from '@/components/ui/Field';
import type { AdminCall } from './adminApi';

const toLines = (question: AdminQuestion | null, tier: TierId) =>
  (question?.answers ?? [])
    .filter((a) => a.tier === tier)
    .map((a) => [a.answer, ...a.aliases].join(' | '))
    .join('\n');

/** One box per tier; one answer per line, alternative spellings after a "|". */
export function QuestionEditor({
  call,
  question,
  onSaved,
  onCancel,
}: {
  call: AdminCall;
  question: AdminQuestion | null;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [category, setCategory] = useState<CategorySlug>(question?.category ?? 'general');
  const [difficulty, setDifficulty] = useState<Difficulty>(question?.difficulty ?? 'medium');
  const [prompt, setPrompt] = useState(question?.prompt ?? 'Name ');
  const [explanation, setExplanation] = useState(question?.explanation ?? '');
  const [tiers, setTiers] = useState<string[]>(() => TIERS.map((t) => toLines(question, t.id)));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const answers = tiers.flatMap((text, i) =>
      text
        .split('\n')
        .map((line) => line.split('|').map((part) => part.trim()).filter(Boolean))
        .filter((parts) => parts.length > 0)
        .map(([answer, ...aliases]) => ({ answer: answer!, aliases, tier: (i + 1) as TierId })),
    );
    const body: QuestionInput = { category, difficulty, prompt: prompt.trim(), explanation: explanation.trim(), answers };
    setBusy(true);
    setError(null);
    try {
      await call(question ? `/questions/${question.id}` : '/questions', { method: question ? 'PUT' : 'POST', body });
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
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
      </div>
      <Field label="Prompt">
        <input className={inputClass} value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={200} required />
      </Field>
      <Field label="Explanation" hint="Shown after the round">
        <textarea className={inputClass} rows={2} value={explanation} onChange={(e) => setExplanation(e.target.value)} maxLength={600} required />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        {TIERS.map((t, i) => (
          <Field key={t.id} label={`${t.name} · ${t.points}`} hint={i === 0 ? 'one per line, aliases after |' : undefined}>
            <textarea className={`${inputClass} font-mono text-xs`} rows={4} value={tiers[i]} onChange={(e) => setTiers((all) => all.map((v, n) => (n === i ? e.target.value : v)))} />
          </Field>
        ))}
      </div>
      {error && (
        <p className="text-bad" role="alert">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-3">
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" busy={busy}>
          {question ? 'Save changes' : 'Create question'}
        </Button>
      </div>
    </form>
  );
}
