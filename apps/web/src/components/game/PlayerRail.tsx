'use client';

import type { PlayerView, Reaction, RoomSnapshot } from '@longtail/shared';
import { AnimatePresence, motion } from 'framer-motion';
import { Avatar } from '@/components/Avatar';
import { CountUp } from './CountUp';

export interface FloatingReaction {
  id: number;
  playerId: string;
  kind: Reaction;
}

export function ReactionBubbles({ reactions, playerId }: { reactions: FloatingReaction[]; playerId: string }) {
  return (
    <span className="pointer-events-none absolute -top-2 right-1">
      <AnimatePresence>
        {reactions
          .filter((r) => r.playerId === playerId)
          .map((r) => (
            <motion.span
              key={r.id}
              initial={{ opacity: 0, y: 8, scale: 0.6 }}
              animate={{ opacity: 1, y: -10, scale: 1 }}
              exit={{ opacity: 0, y: -26 }}
              className="absolute right-0 bg-bone px-1.5 py-0.5 text-xs font-bold text-ink uppercase"
            >
              {r.kind}
            </motion.span>
          ))}
      </AnimatePresence>
    </span>
  );
}

function status(player: PlayerView, state: RoomSnapshot) {
  if (!player.connected) return <span className="label !text-bad">away</span>;
  if (state.phase === 'question') {
    return player.locked ? <span className="label !text-scarce">locked ✓</span> : <span className="label blink">thinking</span>;
  }
  if (state.phase === 'reveal' && player.ready) return <span className="label !text-scarce">ready</span>;
  return null;
}

/** Everyone in the game, ordered by score. A side column on wide screens, a strip on phones. */
export function PlayerRail({ state, reactions }: { state: RoomSnapshot; reactions: FloatingReaction[] }) {
  const players = [...state.players].sort((a, b) => b.score - a.score);
  return (
    <ol className="flex gap-2 overflow-x-auto pt-2 pb-1 lg:flex-col lg:gap-0 lg:overflow-visible lg:pt-0" aria-label="Players">
      {players.map((p, i) => (
        <motion.li
          layout
          key={p.id}
          transition={{ type: 'spring', stiffness: 350, damping: 32 }}
          className={`relative flex min-w-36 items-center gap-2 border-line px-2 py-2 max-lg:border lg:min-w-0 lg:border-b ${p.id === state.you.playerId ? 'bg-raise' : ''}`}
        >
          <span className="num hidden w-4 text-xs text-mute lg:block">{i + 1}</span>
          <Avatar avatar={p.avatar} size={28} dim={!p.connected} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">
              {p.name}
              {p.id === state.you.playerId && <span className="text-mute"> (you)</span>}
            </p>
            {status(p, state)}
          </div>
          <div className="text-right">
            <p className="num text-base leading-none">
              <CountUp value={p.score} />
            </p>
            {p.streak >= 2 && <p className="num text-[10px] text-cult">×{p.streak} run</p>}
          </div>
          <ReactionBubbles reactions={reactions} playerId={p.id} />
        </motion.li>
      ))}
    </ol>
  );
}
