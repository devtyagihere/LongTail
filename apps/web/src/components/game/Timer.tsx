'use client';

import { useEffect } from 'react';
import { sfx } from '@/lib/sound';

/** `sounds` is off where the clock is only informative (the answer is already locked). */
export function Timer({ remaining, total, sounds = true }: { remaining: number | null; total: number; sounds?: boolean }) {
  const seconds = remaining === null ? null : Math.ceil(remaining / 1000);
  const urgent = seconds !== null && seconds <= 5;

  useEffect(() => {
    if (sounds && urgent && seconds! > 0) sfx.tick();
  }, [seconds, urgent, sounds]);

  if (seconds === null) return <p className="label border-t border-line pt-3">No clock. Take your time.</p>;
  return (
    <div className="flex items-center gap-4" role="timer" aria-label={`${seconds} seconds left`}>
      <div className="h-1.5 flex-1 bg-line">
        <div
          className="h-full origin-left transition-[width] duration-100 ease-linear"
          style={{ width: `${Math.min(100, (remaining! / total) * 100)}%`, background: urgent ? 'var(--color-signal)' : 'var(--color-bone)' }}
        />
      </div>
      <span className={`num w-14 text-right text-3xl ${urgent ? 'blink text-signal' : ''}`}>{seconds}</span>
    </div>
  );
}
