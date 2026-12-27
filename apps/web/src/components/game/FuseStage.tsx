'use client';

import { FUSE_METER, type RoomSnapshot } from '@longtail/shared';
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { Avatar } from '@/components/Avatar';
import { TierTag } from '@/components/TierTag';
import { tierColor } from '@/lib/format';
import { sfx } from '@/lib/sound';
import { AcceptedAnswers } from './AcceptedAnswers';
import { AnswerInput } from './AnswerPanel';
import { ReactionBubbles, type FloatingReaction } from './PlayerRail';
import { PromptMeta } from './QuestionStage';
import { ReactionBar } from './Reactions';

/** A burning line. It says "hurry" without ever saying how long is left. */
function FuseLine({ lit }: { lit: boolean }) {
  return (
    <div className="relative h-10" aria-hidden>
      {/* The line stretches to the column; the spark is drawn separately so it keeps its shape. */}
      <svg viewBox="0 0 600 40" className="h-full w-full" preserveAspectRatio="none">
        <path d="M4 26 C80 4 140 40 220 20 S360 6 430 24 S540 34 576 20" fill="none" stroke="var(--color-edge)" strokeWidth="3" strokeDasharray="10 6" vectorEffect="non-scaling-stroke">
          {lit && <animate attributeName="stroke-dashoffset" from="0" to="-32" dur="0.5s" repeatCount="indefinite" />}
        </path>
      </svg>
      {lit && (
        <svg width="30" height="30" viewBox="-15 -15 30 30" className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ left: '96%' }}>
          <path className="flicker" d="M0 -10 L2.8 -2.8 L10 0 L2.8 2.8 L0 10 L-2.8 2.8 L-10 0 L-2.8 -2.8 Z" fill="var(--color-signal)" />
        </svg>
      )}
    </div>
  );
}

export function FuseStage({ state, offset, reactions }: { state: RoomSnapshot; offset: number; reactions: FloatingReaction[] }) {
  const fuse = state.fuse!;
  const prompt = state.prompt;
  const me = state.you.playerId;
  const myTurn = fuse.turnPlayerId === me;
  const players = new Map(state.players.map((p) => [p.id, p]));
  const holder = fuse.turnPlayerId ? players.get(fuse.turnPlayerId) : null;
  const seen = useRef(0);
  const [banner, setBanner] = useState<{ seq: number; text: string; bad: boolean } | null>(null);
  const [, setTick] = useState(0);

  // React to what just happened: sounds and a short banner.
  useEffect(() => {
    const fresh = fuse.events.filter((e) => e.seq > seen.current);
    if (fresh.length === 0) return;
    seen.current = fresh.at(-1)!.seq;
    for (const event of fresh) {
      const who = event.playerId === me ? 'You' : (players.get(event.playerId)?.name ?? 'Someone');
      if (event.type === 'pop') {
        sfx.pop();
        setBanner({ seq: event.seq, text: `Boom! ${who} lost a life`, bad: true });
      } else if (event.type === 'out') setBanner({ seq: event.seq, text: `${who} ${who === 'You' ? 'are' : 'is'} out`, bad: true });
      else if (event.type === 'life') {
        sfx.accept(6);
        setBanner({ seq: event.seq, text: `${who} earned a spare life`, bad: false });
      } else if (event.type === 'pass') sfx.pass();
      else if (event.type === 'reject' && event.playerId !== me) sfx.reject();
    }
    // `players` changes on every snapshot; the sequence number guards against repeats.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fuse.events, me]);

  useEffect(() => {
    if (!banner) return;
    const id = setTimeout(() => setBanner(null), 2600);
    return () => clearTimeout(id);
  }, [banner]);

  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 250);
    return () => clearInterval(id);
  }, []);

  const held = Math.max(0, Math.floor((Date.now() + offset - fuse.turnStartedAt) / 1000));
  const boom = state.phase === 'reveal';
  const lastReject = [...fuse.events].reverse().find((e) => e.type === 'reject' && e.playerId === fuse.turnPlayerId);

  return (
    <motion.div animate={boom ? { x: [0, -14, 12, -9, 6, 0] } : { x: 0 }} transition={{ duration: 0.5 }} className="py-6 sm:py-8">
      <ol className="flex gap-2 overflow-x-auto pt-3 pb-2" aria-label="Turn order">
        {fuse.order.map((id) => {
          const p = players.get(id);
          if (!p) return null;
          const active = fuse.turnPlayerId === id;
          const out = (p.lives ?? 0) <= 0;
          return (
            <li key={id} className={`relative flex min-w-32 items-center gap-2 border px-2 py-2 transition-colors ${active ? 'border-signal bg-raise' : 'border-line'} ${out ? 'opacity-40' : ''}`}>
              {active && <motion.span layoutId="spark" className="absolute -top-2 left-1/2 h-3.5 w-3.5 -translate-x-1/2 rotate-45 bg-signal" />}
              <Avatar avatar={p.avatar} size={28} dim={!p.connected || out} />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{id === me ? 'You' : p.name}</p>
                <p className="flex gap-1" aria-label={`${p.lives ?? 0} lives`}>
                  {out ? <span className="label !text-bad">out</span> : Array.from({ length: p.lives ?? 0 }, (_, i) => <span key={i} className="h-2 w-2 bg-signal" />)}
                </p>
                {!out && (
                  <div
                    className="mt-1.5 h-1 w-16 bg-line"
                    role="meter"
                    aria-label="Spare life meter"
                    aria-valuemin={0}
                    aria-valuemax={FUSE_METER}
                    aria-valuenow={fuse.meters[id] ?? 0}
                    title={`${fuse.meters[id] ?? 0} of ${FUSE_METER} towards a spare life`}
                  >
                    <div className="h-full bg-cult transition-[width] duration-500" style={{ width: `${((fuse.meters[id] ?? 0) / FUSE_METER) * 100}%` }} />
                  </div>
                )}
              </div>
              <ReactionBubbles reactions={reactions} playerId={id} />
            </li>
          );
        })}
      </ol>

      {prompt && (
        <motion.div key={prompt.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="mt-5">
          <PromptMeta prompt={prompt} />
          <h1 className="display mt-2 text-4xl sm:text-5xl">{prompt.text}</h1>
        </motion.div>
      )}

      <div className="mt-4">
        <FuseLine lit={state.phase === 'question'} />
      </div>

      <div className="relative mt-2">
        <AnimatePresence>
          {banner && (
            <motion.p key={banner.seq} initial={{ opacity: 0, scale: 1.25 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className={`display mb-3 text-4xl ${banner.bad ? 'text-bad' : 'text-scarce'}`} role="status">
              {banner.text}
            </motion.p>
          )}
        </AnimatePresence>

        {state.phase === 'question' && (
          <>
            <p className="label mb-3 flex items-center justify-between">
              <span className={myTurn ? '!text-signal' : ''}>{myTurn ? 'Your turn. Pass it on!' : `${holder?.name ?? '…'} has the fuse`}</span>
              <span className="num">held {held}s</span>
            </p>
            {myTurn ? (
              <AnswerInput code={state.code} round={state.round} placeholder="Name one not yet said" />
            ) : (
              <p className="border-b-2 border-line pb-3 text-2xl text-mute">
                {lastReject?.text ? (
                  <>
                    Tried <span className="line-through">{lastReject.text}</span>
                    <span className="blink">…</span>
                  </>
                ) : (
                  <span className="blink">thinking…</span>
                )}
              </p>
            )}
            {state.players.find((p) => p.id === me)?.lives === null && <p className="mt-2 text-sm text-mute">You are watching. You join at the next game.</p>}
          </>
        )}
      </div>

      {state.phase === 'question' && (
        <div className="mt-6">
          <p className="label mb-2">Said so far ({fuse.used.length})</p>
          <ul className="flex flex-wrap gap-1.5">
            {[...fuse.used].reverse().map((u) => (
              <motion.li key={u.answer} layout initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="flex items-center gap-2 border px-2 py-1 text-sm font-medium" style={{ borderColor: tierColor(u.tier) }}>
                {u.answer}
                <span className="label">{u.playerId === me ? 'you' : players.get(u.playerId)?.name}</span>
                <TierTag tier={u.tier} />
              </motion.li>
            ))}
          </ul>
        </div>
      )}

      {state.phase === 'reveal' && state.reveal && (
        <div className="mt-6">
          <p className="label mb-2">What else would have worked</p>
          <AcceptedAnswers answers={state.reveal.answers} picked={new Map()} />
        </div>
      )}

      <div className="mt-6">
        <ReactionBar code={state.code} />
      </div>
    </motion.div>
  );
}
