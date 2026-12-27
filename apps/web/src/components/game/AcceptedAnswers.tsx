'use client';

import { TIERS, type RevealAnswer, type TierId } from '@longtail/shared';
import { motion } from 'framer-motion';
import { useState } from 'react';
import { tierColor } from '@/lib/format';

const PREVIEW = 14;

/** The whole list, rarest tier first. `picked` marks what players said. */
export function AcceptedAnswers({ answers, picked }: { answers: RevealAnswer[]; picked: Map<string, { color: string; mine: boolean }> }) {
  const [open, setOpen] = useState<TierId[]>([]);
  return (
    <div className="border-t border-line">
      {[...TIERS].reverse().map((tier, row) => {
        const all = answers.filter((a) => a.tier === tier.id);
        if (all.length === 0) return null;
        const expanded = open.includes(tier.id);
        // Never hide an answer somebody gave.
        const shown = expanded ? all : all.filter((a, i) => i < PREVIEW || picked.has(a.answer));
        return (
          <motion.div
            key={tier.id}
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.15 + row * 0.07 }}
            className="grid gap-x-4 gap-y-2 border-b border-line py-3 sm:grid-cols-[8rem_1fr]"
          >
            <div className="flex items-baseline gap-2 sm:block">
              <p className="label !text-bone">{tier.name}</p>
              <p className="num text-lg" style={{ color: tierColor(tier.id) }}>
                {tier.points}
              </p>
            </div>
            <ul className="flex flex-wrap content-start gap-x-1.5 gap-y-1.5">
              {shown.map((a) => {
                const who = picked.get(a.answer);
                return (
                  <li
                    key={a.answer}
                    className={`border px-2 py-0.5 text-sm ${who?.mine ? 'font-semibold text-ink' : who ? 'font-semibold' : 'border-line text-bone/85'}`}
                    style={who ? { borderColor: who.color, background: who.mine ? who.color : undefined } : undefined}
                  >
                    {a.answer}
                  </li>
                );
              })}
              {all.length > shown.length && (
                <li>
                  <button type="button" onClick={() => setOpen([...open, tier.id])} className="px-1 py-0.5 text-sm text-mute underline underline-offset-4 hover:text-bone">
                    +{all.length - shown.length} more
                  </button>
                </li>
              )}
            </ul>
          </motion.div>
        );
      })}
    </div>
  );
}
