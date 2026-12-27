'use client';

import type { RoomSnapshot, SubmitRejection, SubmitResult } from '@longtail/shared';
import { motion } from 'framer-motion';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { TierTag } from '@/components/TierTag';
import { Button } from '@/components/ui/Button';
import { tierColor } from '@/lib/format';
import { useSocket } from '@/lib/socket';
import { sfx } from '@/lib/sound';

export const REJECTIONS: Record<SubmitRejection, string> = {
  unknown: 'Not on the list. Try another.',
  used: 'Already said. Find a fresh one.',
  locked: 'You already have an answer in.',
  closed: 'Too late for that one.',
  turn: 'Wait for your turn.',
  rate: 'Easy! Give it a second.',
};

/** Text entry shared by both game formats. Wrong guesses stay selected, ready to retype. */
export function AnswerInput({
  code,
  round,
  remaining,
  enabled = true,
  placeholder = 'Type your answer',
  onAccepted,
}: {
  code: string;
  round: number;
  remaining?: number | null;
  enabled?: boolean;
  placeholder?: string;
  onAccepted?: (result: SubmitResult) => void;
}) {
  const { emit } = useSocket();
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [shakes, setShakes] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const sending = useRef(false);
  const autoSent = useRef(false);

  useEffect(() => {
    setDraft('');
    setProblem(null);
    autoSent.current = false;
  }, [round]);

  useEffect(() => {
    if (enabled) input.current?.focus({ preventScroll: true });
  }, [enabled, round]);

  const submit = async (text: string) => {
    if (!text.trim() || sending.current || !enabled) return;
    sending.current = true;
    const res = await emit<'game:submit', SubmitResult>('game:submit', { code, round, text: text.trim() });
    sending.current = false;
    if (!res.ok) return setProblem(res.error);
    if (res.accepted) {
      sfx.accept(res.tier!);
      setDraft('');
      setProblem(null);
      onAccepted?.(res);
      return;
    }
    sfx.reject();
    setShakes((n) => n + 1);
    setProblem(REJECTIONS[res.reason!]);
    input.current?.select();
  };

  // Whatever is typed when the clock runs out still gets a chance.
  useEffect(() => {
    if (remaining === null || remaining === undefined || remaining > 450 || autoSent.current || !draft.trim()) return;
    autoSent.current = true;
    void submit(draft);
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submit(draft);
  };

  return (
    <form onSubmit={onSubmit} autoComplete="off">
      <div key={shakes} className={`flex items-center gap-3 border-b-2 pb-2 transition-colors ${shakes ? 'shake' : ''} ${problem ? 'border-bad' : enabled ? 'border-signal' : 'border-line'}`}>
        <label htmlFor="answer" className="sr-only">
          Your answer
        </label>
        <input
          id="answer"
          ref={input}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setProblem(null);
          }}
          disabled={!enabled}
          maxLength={80}
          placeholder={placeholder}
          autoCapitalize="words"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="send"
          className="display min-w-0 flex-1 bg-transparent text-3xl placeholder:text-mute/45 focus:outline-none sm:text-5xl"
        />
        <Button type="submit" disabled={!enabled || !draft.trim()} size="md">
          Lock in
        </Button>
      </div>
      <p className="mt-2 min-h-6 text-sm font-medium text-bad" role="status">
        {problem}
      </p>
    </form>
  );
}

/** The question-phase answer area: the input, then the locked-in stamp. */
export function AnswerPanel({ state, remaining }: { state: RoomSnapshot; remaining: number | null }) {
  const { answer, rejected } = state.you;
  const waiting = state.players.filter((p) => p.connected && !p.locked).length;

  if (answer) {
    return (
      <motion.div initial={{ scale: 1.12, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 22 }} className="border-l-4 pl-4" style={{ borderColor: tierColor(answer.tier) }}>
        <div className="flex flex-wrap items-center gap-3">
          <TierTag tier={answer.tier} />
          {answer.streakBonus > 0 && <span className="label !text-cult">includes +{answer.streakBonus} streak</span>}
        </div>
        <p className="display mt-1 text-4xl break-words sm:text-6xl" style={{ color: tierColor(answer.tier) }}>
          {answer.answer}
        </p>
        <p className="num mt-1 text-2xl">+{answer.points}</p>
        {waiting > 0 && state.players.length > 1 && (
          <p className="label mt-3">
            Locked in. Waiting for {waiting} more<span className="blink">…</span>
          </p>
        )}
      </motion.div>
    );
  }

  return (
    <div>
      <AnswerInput code={state.code} round={state.round} remaining={remaining} />
      {rejected.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Rejected guesses">
          {rejected.map((guess, i) => (
            <motion.li key={`${guess}-${i}`} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} className="border border-line px-2 py-0.5 text-sm text-mute line-through">
              {guess}
            </motion.li>
          ))}
        </ul>
      )}
    </div>
  );
}
