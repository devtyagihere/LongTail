'use client';

import type { RoomSnapshot, SettingsPatch } from '@longtail/shared';
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/ui/Button';
import { useRemaining } from '@/lib/hooks';
import { copyText } from '@/lib/share';
import { useSocket } from '@/lib/socket';
import { sfx } from '@/lib/sound';
import { useUi } from '@/lib/ui';
import { ReactionBubbles, type FloatingReaction } from './PlayerRail';
import { ReactionBar } from './Reactions';
import { SettingsForm } from './SettingsForm';

export function Lobby({ state, offset, reactions }: { state: RoomSnapshot; offset: number; reactions: FloatingReaction[] }) {
  const { emit } = useSocket();
  const { toast } = useUi();
  const me = state.you.playerId;
  const isPublic = state.mode === 'public';
  const host = !isPublic && state.hostId === me;
  const startsIn = useRemaining(state.startsAt, offset);
  const [starting, setStarting] = useState(false);
  const count = useRef(state.players.length);

  useEffect(() => {
    if (state.players.length > count.current) sfx.join();
    count.current = state.players.length;
  }, [state.players.length]);

  const report = (res: { ok: boolean; error?: string }) => {
    if (!res.ok) toast(res.error!, 'error');
  };
  const copy = async (text: string, what: string) => toast((await copyText(text)) ? `${what} copied` : 'Could not copy', 'success');
  const update = async (settings: SettingsPatch) => report(await emit('room:settings', { code: state.code, settings }));
  const start = async () => {
    setStarting(true);
    report(await emit('room:start', { code: state.code }));
    setStarting(false);
  };

  const connected = state.players.filter((p) => p.connected).length;
  const needTwo = state.settings.format === 'fuse' && connected < 2;

  return (
    <div className="grid gap-10 py-8 lg:grid-cols-[1fr_1.05fr] lg:gap-16">
      <section>
        <p className="label">{isPublic ? 'Public game' : 'Room code'}</p>
        {isPublic ? (
          <h1 className="display mt-2 text-6xl">Finding players</h1>
        ) : (
          <>
            <h1 className="num mt-2 text-7xl font-bold tracking-[0.18em] text-signal sm:text-8xl" aria-label={`Room code ${state.code.split('').join(' ')}`}>
              {state.code}
            </h1>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button variant="secondary" size="sm" onClick={() => copy(state.code, 'Code')}>
                Copy code
              </Button>
              <Button variant="secondary" size="sm" onClick={() => copy(`${window.location.origin}/room/${state.code}`, 'Invite link')}>
                Copy invite link
              </Button>
            </div>
          </>
        )}

        <div className="mt-8 flex items-baseline justify-between border-b border-line pb-2">
          <h2 className="label">Players</h2>
          <span className="num text-sm text-mute">
            {state.players.length}/{state.settings.maxPlayers}
          </span>
        </div>
        <ul>
          <AnimatePresence initial={false}>
            {state.players.map((p) => (
              <motion.li key={p.id} layout initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }} className="relative flex items-center gap-3 border-b border-line py-2.5">
                <Avatar avatar={p.avatar} size={36} dim={!p.connected} />
                <span className="min-w-0 flex-1 truncate font-semibold">
                  {p.name}
                  {p.id === me && <span className="font-normal text-mute"> (you)</span>}
                </span>
                {!p.connected && <span className="label !text-bad">away</span>}
                {p.wins > 0 && <span className="label !text-cult">{p.wins}W</span>}
                {!isPublic && p.isHost && <span className="label !text-signal">host</span>}
                {host && p.id !== me && (
                  <Button variant="ghost" size="sm" aria-label={`Remove ${p.name}`} onClick={async () => report(await emit('room:kick', { code: state.code, playerId: p.id }))}>
                    Remove
                  </Button>
                )}
                <ReactionBubbles reactions={reactions} playerId={p.id} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
        {state.players.length < 2 && <p className="mt-3 text-sm text-mute">{isPublic ? 'Waiting for someone else to show up…' : 'Share the code to bring friends in.'}</p>}
        <div className="mt-5">
          <ReactionBar code={state.code} />
        </div>
      </section>

      <section>
        {isPublic ? (
          <div className="border-y border-line py-8 text-center" role="status">
            {startsIn !== null ? (
              <>
                <p className="label">Game starts in</p>
                <p className="display num mt-1 text-8xl text-signal">{Math.ceil(startsIn / 1000)}</p>
              </>
            ) : (
              <p className="display text-3xl text-mute">Starts when a second player joins</p>
            )}
            <p className="mt-4 text-sm text-mute">
              Standard rules: {state.settings.format === 'fuse' ? `Fuse, ${state.settings.lives} lives` : `${state.settings.rounds} rounds, ${state.settings.timeLimit} seconds, Clash on`}.
            </p>
          </div>
        ) : (
          <>
            <div className="mb-6 flex items-center justify-between gap-4 border-b border-line pb-4">
              <h2 className="label">{host ? 'Your rules' : 'Rules (set by the host)'}</h2>
              {host ? (
                <Button size="lg" onClick={start} busy={starting} disabled={needTwo}>
                  Start game
                </Button>
              ) : (
                <span className="label blink">Waiting for the host</span>
              )}
            </div>
            {host && needTwo && <p className="mb-4 text-sm text-cult">Fuse needs at least two players.</p>}
            <SettingsForm variant="room" value={state.settings} disabled={!host} onChange={update} />
          </>
        )}
      </section>
    </div>
  );
}
