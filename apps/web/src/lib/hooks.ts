'use client';

import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';

/** Milliseconds left until a server timestamp. null when there is no deadline. */
export function useRemaining(endsAt: number | null | undefined, offset: number): number | null {
  const [, setFrame] = useState(0);
  useEffect(() => {
    if (!endsAt) return;
    const id = setInterval(() => setFrame((n) => n + 1), 100);
    return () => clearInterval(id);
  }, [endsAt]);
  return endsAt ? Math.max(0, endsAt - (Date.now() + offset)) : null;
}

/** Counts up (or down) to the target, starting from `from` on first show. */
export function useCountUp(target: number, duration = 700, from = target): number {
  const reduced = useReducedMotion();
  const [value, setValue] = useState(from);
  const current = useRef(from);

  useEffect(() => {
    if (reduced || current.current === target) {
      current.current = target;
      setValue(target);
      return;
    }
    const from = current.current;
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      current.current = Math.round(from + (target - from) * eased);
      setValue(current.current);
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [target, duration, reduced]);

  return value;
}

/** Loads something once the token is known, with retry. */
export function useLoad<T>(load: (signal: AbortSignal) => Promise<T>, deps: unknown[], enabled = true) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const loader = useRef(load);
  loader.current = load;

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setError(null);
    loader
      .current(controller.signal)
      .then((result) => !controller.signal.aborted && setData(result))
      .catch((err: Error) => !controller.signal.aborted && setError(err.message));
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, attempt, enabled]);

  return { data, error, loading: enabled && data === null && error === null, reload: () => setAttempt((n) => n + 1) };
}
