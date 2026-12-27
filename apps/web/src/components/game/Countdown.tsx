'use client';

import type { RoomSnapshot } from '@longtail/shared';
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect } from 'react';
import { useRemaining } from '@/lib/hooks';
import { sfx } from '@/lib/sound';

export function Countdown({ state, offset }: { state: RoomSnapshot; offset: number }) {
  const remaining = useRemaining(state.endsAt, offset) ?? 0;
  const first = state.round === 0;
  const count = Math.max(1, Math.ceil(remaining / 1000));
  const last = state.totalRounds > 0 && state.round + 1 === state.totalRounds;

  useEffect(() => {
    if (first) sfx.count();
  }, [count, first]);

  return (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center text-center" aria-live="assertive">
      <p className="label">{first ? (state.settings.format === 'fuse' ? 'Light the fuse' : 'Get ready') : last ? 'Final round' : 'Next'}</p>
      {first ? (
        <AnimatePresence mode="wait">
          <motion.p
            key={count}
            initial={{ scale: 1.7, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.6, opacity: 0 }}
            transition={{ duration: 0.22 }}
            className="display num text-[11rem] leading-none text-signal"
          >
            {count}
          </motion.p>
        </AnimatePresence>
      ) : (
        <motion.p initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="display mt-3 text-8xl">
          Round <span className="text-signal">{state.round + 1}</span>
        </motion.p>
      )}
    </div>
  );
}
