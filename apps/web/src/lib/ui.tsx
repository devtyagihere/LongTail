'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

interface Toast {
  id: number;
  message: string;
  tone: 'info' | 'error' | 'success';
}

interface Ui {
  /** Hides the site chrome while a round is being played. */
  focus: boolean;
  setFocus(on: boolean): void;
  toast(message: string, tone?: Toast['tone']): void;
}

const Context = createContext<Ui | null>(null);

export function UiProvider({ children }: { children: ReactNode }) {
  const [focus, setFocus] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const toast = useCallback((message: string, tone: Toast['tone'] = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((list) => [...list.slice(-2), { id, message, tone }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 4200);
  }, []);

  const value = useMemo(() => ({ focus, setFocus, toast }), [focus, toast]);

  return (
    <Context.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-50 flex flex-col items-center gap-2 px-4" aria-live="polite">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: -14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="pointer-events-auto max-w-md border-l-4 bg-raise px-4 py-3 text-sm shadow-[4px_4px_0_0_rgba(0,0,0,0.5)]"
              style={{
                borderColor:
                  t.tone === 'error' ? 'var(--color-bad)' : t.tone === 'success' ? 'var(--color-scarce)' : 'var(--color-signal)',
              }}
              role={t.tone === 'error' ? 'alert' : 'status'}
            >
              {t.message}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </Context.Provider>
  );
}

export function useUi(): Ui {
  const ui = useContext(Context);
  if (!ui) throw new Error('useUi outside UiProvider');
  return ui;
}
