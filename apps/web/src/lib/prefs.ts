'use client';

import type { GameSettings } from '@longtail/shared';
import { useSyncExternalStore } from 'react';

export interface Preferences {
  muted: boolean;
  /** Last settings used on the Custom Game screen. */
  custom: Partial<GameSettings> | null;
}

const KEY = 'longtail.prefs';
const DEFAULTS: Preferences = { muted: false, custom: null };

let cache: Preferences | null = null;
const listeners = new Set<() => void>();

export function getPrefs(): Preferences {
  if (typeof window === 'undefined') return DEFAULTS;
  if (!cache) {
    try {
      cache = { ...DEFAULTS, ...JSON.parse(window.localStorage.getItem(KEY) ?? '{}') };
    } catch {
      cache = DEFAULTS;
    }
  }
  return cache!;
}

export function setPrefs(changes: Partial<Preferences>): void {
  cache = { ...getPrefs(), ...changes };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // Storage unavailable: keep the choice for this visit.
  }
  listeners.forEach((fn) => fn());
}

export function usePrefs(): Preferences {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    getPrefs,
    () => DEFAULTS,
  );
}
