'use client';

import { REACTIONS } from '@longtail/shared';
import { useState } from 'react';
import { useSocket } from '@/lib/socket';

export function ReactionBar({ code }: { code: string }) {
  const { emit } = useSocket();
  const [cooling, setCooling] = useState(false);
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Send a reaction">
      {REACTIONS.map((kind) => (
        <button
          key={kind}
          type="button"
          disabled={cooling}
          onClick={() => {
            setCooling(true);
            setTimeout(() => setCooling(false), 900);
            void emit('room:react', { code, kind });
          }}
          className="label border border-line px-2.5 py-1.5 transition-transform hover:border-bone hover:!text-bone active:scale-90 disabled:opacity-50"
        >
          {kind}
        </button>
      ))}
    </div>
  );
}
