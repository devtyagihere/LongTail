'use client';

import { categoryShort, type RoomSnapshot } from '@longtail/shared';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { buttonClass } from '@/components/ui/Button';
import { ErrorState, Loading } from '@/components/ui/States';
import { MODE_NAMES } from '@/lib/format';
import { useReactions, useRoom, useSocket } from '@/lib/socket';
import { sfx } from '@/lib/sound';
import { useUi } from '@/lib/ui';
import { Countdown } from './Countdown';
import { FinalStage } from './FinalStage';
import { FuseStage } from './FuseStage';
import { GameBar, type Exit } from './GameBar';
import { Lobby } from './Lobby';
import { PlayerRail } from './PlayerRail';
import { QuestionStage } from './QuestionStage';
import { RevealStage } from './RevealStage';

const GONE = {
  kicked: 'The host removed you from this room.',
  closed: 'This room was closed.',
  expired: 'That game is no longer running.',
};

function barTitle(state: RoomSnapshot) {
  const inRound = state.phase !== 'lobby' && state.phase !== 'finished' && state.round > 0;
  const fuse = state.settings.format === 'fuse';
  return (
    <p className="truncate">
      <span className="label mr-3">{state.mode === 'private' ? `Room ${state.code}` : MODE_NAMES[state.mode]}</span>
      {inRound && (
        <span className="num text-sm">
          {fuse ? 'Prompt' : 'Round'} {state.round}
          {state.totalRounds > 0 && `/${state.totalRounds}`}
          {state.prompt && <span className="text-mute max-sm:hidden"> · {categoryShort(state.prompt.category)}</span>}
        </span>
      )}
    </p>
  );
}

/** Renders whatever the server says the room is doing right now. */
export function GameRoom({ code, onLeave, onPlayAgain }: { code: string; onLeave: () => void; onPlayAgain?: () => void }) {
  const { state, gone, offset } = useRoom(code);
  const { emit } = useSocket();
  const reactions = useReactions(code);
  const { setFocus } = useUi();
  const phase = state?.phase;
  const playing = phase === 'countdown' || phase === 'question' || phase === 'reveal';
  const previous = useRef(phase);
  // Inside a room the game bar is the only chrome, so the site header steps aside.
  const immersed = Boolean(state) && !gone;

  useEffect(() => {
    setFocus(immersed);
    return () => setFocus(false);
  }, [immersed, setFocus]);

  useEffect(() => {
    if (previous.current === 'question' && phase === 'reveal' && state?.settings.format !== 'fuse') sfx.reveal();
    if (previous.current !== phase) window.scrollTo({ top: 0 });
    previous.current = phase;
  }, [phase, state?.settings.format]);

  if (gone) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-16">
        <ErrorState message={GONE[gone]}>
          <Link href="/" className={buttonClass('secondary')}>
            Home
          </Link>
        </ErrorState>
      </main>
    );
  }
  if (!state) return <Loading label="Joining the game" />;

  const me = state.players.find((p) => p.id === state.you.playerId);
  const solo = state.mode !== 'private' && state.mode !== 'public';
  const multi = !solo && state.players.length > 1;

  const exit: Exit = !solo
    ? { label: 'Leave room', confirm: playing ? 'Your score in this game will be lost.' : undefined, action: onLeave }
    : state.mode === 'daily'
      ? {
          label: 'Pause and leave',
          confirm: playing ? 'Your progress is saved, but the clock on the current round keeps running.' : undefined,
          action: onLeave,
        }
      : phase === 'finished'
        ? { label: 'Close', action: onLeave }
        : {
            label: state.mode === 'practice' ? 'Finish practice' : 'End game',
            confirm: state.mode === 'practice' ? undefined : 'You will get your results for the rounds played so far.',
            action: () => void emit('game:end', { code }),
          };

  const stage =
    phase === 'lobby' ? (
      <Lobby state={state} offset={offset} reactions={reactions} />
    ) : phase === 'finished' && state.final ? (
      <FinalStage state={state} onPlayAgain={onPlayAgain} onLeave={onLeave} />
    ) : state.settings.format === 'fuse' && state.fuse && phase !== 'countdown' ? (
      <FuseStage state={state} offset={offset} reactions={reactions} />
    ) : phase === 'countdown' ? (
      <Countdown state={state} offset={offset} />
    ) : phase === 'question' && state.prompt ? (
      <QuestionStage state={state} offset={offset} />
    ) : phase === 'reveal' && state.reveal ? (
      <RevealStage state={state} offset={offset} />
    ) : (
      <Loading />
    );

  const rail = multi && (phase === 'question' || phase === 'reveal') && state.settings.format === 'rounds';

  return (
    <main className="mx-auto max-w-6xl px-4 pb-10 sm:px-8">
      <GameBar left={barTitle(state)} score={playing && state.settings.format === 'rounds' && state.mode !== 'practice' ? (me?.score ?? 0) : null} exit={exit} />
      {rail ? (
        <div className="lg:grid lg:grid-cols-[1fr_17rem] lg:gap-10">
          <aside className="order-2 lg:sticky lg:top-4 lg:self-start lg:pt-6">
            <PlayerRail state={state} reactions={reactions} />
          </aside>
          <div className="order-1 min-w-0 lg:col-start-1 lg:row-start-1">{stage}</div>
        </div>
      ) : (
        <div className={playing && state.settings.format === 'rounds' ? 'mx-auto max-w-4xl' : ''}>{stage}</div>
      )}
    </main>
  );
}
