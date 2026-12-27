'use client';

import type { RoomSnapshot, TierId } from '@longtail/shared';
import { motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { Avatar } from '@/components/Avatar';
import { Curve } from '@/components/Curve';
import { TierTag } from '@/components/TierTag';
import { Button } from '@/components/ui/Button';
import { tierColor } from '@/lib/format';
import { useRemaining } from '@/lib/hooks';
import { useSocket } from '@/lib/socket';
import { AcceptedAnswers } from './AcceptedAnswers';
import { CountUp } from './CountUp';
import { PromptMeta } from './QuestionStage';
import { ReportDialog } from './ReportDialog';

const REVEAL_MS = 15_000;

export function RevealStage({ state, offset }: { state: RoomSnapshot; offset: number }) {
  const { emit } = useSocket();
  const reveal = state.reveal!;
  const prompt = state.prompt!;
  const me = state.you.playerId;
  const solo = state.mode !== 'private' && state.mode !== 'public';
  const practice = state.mode === 'practice';
  const host = state.mode === 'private' && state.hostId === me;
  const last = state.totalRounds > 0 && state.round >= state.totalRounds;
  const remaining = useRemaining(state.endsAt, offset);
  const [reporting, setReporting] = useState(false);
  const nextButton = useRef<HTMLButtonElement>(null);

  const players = new Map(state.players.map((p) => [p.id, p]));
  const multi = reveal.results.length > 1;
  const mine = reveal.results.find((r) => r.playerId === me);
  const ready = players.get(me)?.ready ?? false;
  const connected = state.players.filter((p) => p.connected);

  const counts: Partial<Record<TierId, number>> = {};
  for (const a of reveal.answers) counts[a.tier] = (counts[a.tier] ?? 0) + 1;

  const picked = new Map<string, { color: string; mine: boolean }>();
  for (const r of reveal.results) {
    if (!r.answer || !r.tier) continue;
    const mineAlready = picked.get(r.answer)?.mine;
    picked.set(r.answer, { color: multi ? (players.get(r.playerId)?.avatar.color ?? tierColor(r.tier)) : tierColor(r.tier), mine: mineAlready || r.playerId === me });
  }
  // My own colour wins when somebody shares my answer.
  if (mine?.answer) picked.set(mine.answer, { color: tierColor(mine.tier), mine: true });

  const markers = reveal.results
    .filter((r) => r.answer && r.tier)
    .map((r) => ({
      id: r.playerId,
      tier: r.tier!,
      label: multi ? (r.playerId === me ? 'You' : (players.get(r.playerId)?.name ?? '?')) : r.answer!,
      color: multi ? players.get(r.playerId)?.avatar.color : undefined,
    }));

  // Focus "next" after a beat, so a double-tapped Enter does not skip the reveal.
  useEffect(() => {
    const id = setTimeout(() => nextButton.current?.focus({ preventScroll: true }), 700);
    return () => clearTimeout(id);
  }, [state.round]);

  const next = () => void emit('game:next', { code: state.code, round: state.round });
  const nextLabel = solo
    ? practice
      ? 'Next prompt'
      : last
        ? 'See results'
        : 'Next round'
    : host
      ? last
        ? 'Show results'
        : 'Next round'
      : ready
        ? 'Waiting for others'
        : "I'm ready";

  return (
    <div className="pt-6 pb-28">
      <PromptMeta prompt={prompt} />
      <h1 className="display mt-2 text-3xl sm:text-4xl">{prompt.text}</h1>

      <div className={`mt-6 grid gap-8 ${multi ? 'lg:grid-cols-[1fr_1.1fr]' : ''}`}>
        <div>
          {mine?.answer ? (
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="border-l-4 pl-4" style={{ borderColor: tierColor(mine.tier) }}>
              <TierTag tier={mine.tier} />
              <p className="display mt-1 text-4xl break-words sm:text-5xl" style={{ color: tierColor(mine.tier) }}>
                {mine.answer}
              </p>
              <p className="num mt-1 text-3xl">
                +<CountUp value={mine.points} from={0} />
              </p>
              <p className="label mt-1 flex flex-wrap gap-x-3">
                {mine.streakBonus > 0 && <span className="!text-cult">+{mine.streakBonus} streak</span>}
                {mine.clashPenalty > 0 && <span className="!text-bad">clash −{mine.clashPenalty}</span>}
              </p>
            </motion.div>
          ) : (
            <div className="border-l-4 border-edge pl-4">
              <p className="label">{practice ? 'Revealed' : mine ? 'No answer' : 'You joined after this round'}</p>
              <p className="display mt-1 text-4xl text-mute">{practice ? 'Here is the list' : mine ? '+0' : 'Jump in next round'}</p>
            </div>
          )}
          <p className="mt-5 max-w-prose text-mute">{reveal.explanation}</p>
        </div>

        {multi && (
          <table className="w-full self-start border-t border-line text-left">
            <caption className="sr-only">What everyone answered this round</caption>
            <tbody>
              {[...reveal.results]
                .sort((a, b) => b.points - a.points)
                .map((r, i) => {
                  const p = players.get(r.playerId);
                  if (!p) return null;
                  return (
                    <motion.tr key={r.playerId} initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.08 }} className={`border-b border-line ${r.playerId === me ? 'bg-raise' : ''}`}>
                      <td className="w-10 py-2 pl-2">
                        <Avatar avatar={p.avatar} size={28} />
                      </td>
                      <td className="max-w-0 py-2">
                        <span className="block truncate text-sm text-mute">{p.name}</span>
                        <span className="block truncate font-semibold">{r.answer ?? '—'}</span>
                      </td>
                      <td className="w-24 py-2 max-sm:hidden">
                        <TierTag tier={r.tier} />
                      </td>
                      <td className="w-20 py-2 pr-2 text-right">
                        <span className="num text-lg" style={{ color: tierColor(r.tier) }}>
                          +{r.points}
                        </span>
                        {r.clashPenalty > 0 && <span className="label block !text-bad">clash</span>}
                      </td>
                    </motion.tr>
                  );
                })}
            </tbody>
          </table>
        )}
      </div>

      <div className="mt-10">
        <Curve plot={160} counts={counts} markers={markers} />
      </div>
      <div className="mt-8">
        <p className="label mb-2">Every accepted answer ({reveal.answers.length})</p>
        <AcceptedAnswers answers={reveal.answers} picked={picked} />
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-ink">
        {state.endsAt !== null && remaining !== null && (
          <div className="h-1 bg-line" aria-hidden>
            <div className="h-full bg-signal" style={{ width: `${(remaining / REVEAL_MS) * 100}%` }} />
          </div>
        )}
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:px-8">
          <Button variant="ghost" size="sm" onClick={() => setReporting(true)}>
            Report
          </Button>
          <div className="ml-auto flex items-center gap-3">
            {!solo && (
              <span className="label">
                {connected.filter((p) => p.ready).length}/{connected.length} ready
              </span>
            )}
            {practice && (
              <Button variant="secondary" onClick={() => void emit('game:end', { code: state.code })}>
                Finish
              </Button>
            )}
            <Button ref={nextButton} onClick={next} disabled={!solo && !host && ready}>
              {nextLabel}
            </Button>
          </div>
        </div>
      </div>

      <ReportDialog open={reporting} onClose={() => setReporting(false)} questionId={prompt.id} suggestion={state.you.rejected.at(-1)} />
    </div>
  );
}
