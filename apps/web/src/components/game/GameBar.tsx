'use client';

import { motion } from 'framer-motion';
import { useState, type ReactNode } from 'react';
import { SoundToggle } from '@/components/SoundToggle';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { CountUp } from './CountUp';

export interface Exit {
  label: string;
  /** Asks first when set. */
  confirm?: string;
  action: () => void;
}

/** The only chrome on screen while playing. */
export function GameBar({ left, score, exit }: { left: ReactNode; score: number | null; exit: Exit }) {
  const [asking, setAsking] = useState(false);
  return (
    <div className="flex h-14 items-center gap-3 border-b border-line">
      <button
        type="button"
        onClick={() => (exit.confirm ? setAsking(true) : exit.action())}
        className="-ml-2 grid h-9 w-9 place-items-center text-2xl text-mute hover:text-bone"
        aria-label={exit.label}
        title={exit.label}
      >
        ×
      </button>
      <div className="min-w-0 flex-1">{left}</div>
      <SoundToggle />
      {score !== null && (
        <motion.div key={score} initial={{ scale: 1.18 }} animate={{ scale: 1 }} className="min-w-16 text-right" aria-label={`Your score: ${score}`}>
          <span className="label block">Score</span>
          <span className="num text-xl leading-none">
            <CountUp value={score} />
          </span>
        </motion.div>
      )}
      <Modal open={asking} onClose={() => setAsking(false)} title={exit.label}>
        <p className="text-mute">{exit.confirm}</p>
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="secondary" onClick={() => setAsking(false)}>
            Keep playing
          </Button>
          <Button
            onClick={() => {
              setAsking(false);
              exit.action();
            }}
          >
            {exit.label}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
