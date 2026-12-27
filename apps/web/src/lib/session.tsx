'use client';

import type { AuthResponse, UserProfile } from '@longtail/shared';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, ApiError } from './api';

const TOKEN_KEY = 'longtail.token';

const storage = {
  get: () => {
    try {
      return window.localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set: (token: string) => {
    try {
      window.localStorage.setItem(TOKEN_KEY, token);
    } catch {
      // Private browsing: the session lasts as long as the tab.
    }
  },
  clear: () => {
    try {
      window.localStorage.removeItem(TOKEN_KEY);
    } catch {
      // Nothing to clear.
    }
  },
};

interface Session {
  user: UserProfile | null;
  token: string | null;
  error: string | null;
  retry(): void;
  updateProfile(changes: Partial<Pick<UserProfile, 'name' | 'avatar'>>): Promise<void>;
  signInWithGoogle(credential: string): Promise<void>;
  /** Signs out and continues as a brand new guest. */
  signOut(): Promise<void>;
  /** For when the server no longer recognises the stored token. */
  renew(): Promise<void>;
}

const Context = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<{ token: string; user: UserProfile } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<Promise<void> | null>(null);

  const adopt = useCallback((res: AuthResponse) => {
    storage.set(res.token);
    setAuth(res);
  }, []);

  const bootstrap = useCallback(() => {
    // Strict mode mounts twice; only one guest should be created.
    pending.current ??= (async () => {
      setError(null);
      try {
        const token = storage.get();
        if (token) {
          try {
            setAuth({ token, user: await api<UserProfile>('/me', { token }) });
            return;
          } catch (err) {
            if (!(err instanceof ApiError && err.status === 401)) throw err;
          }
        }
        adopt(await api<AuthResponse>('/auth/guest', { body: {} }));
      } catch (err) {
        setError((err as Error).message);
      } finally {
        pending.current = null;
      }
    })();
    return pending.current;
  }, [adopt]);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const value = useMemo<Session>(
    () => ({
      user: auth?.user ?? null,
      token: auth?.token ?? null,
      error,
      retry: () => void bootstrap(),
      async updateProfile(changes) {
        const user = await api<UserProfile>('/me', { method: 'PATCH', body: changes, token: auth?.token });
        setAuth((current) => (current ? { ...current, user } : current));
      },
      async signInWithGoogle(credential) {
        adopt(await api<AuthResponse>('/auth/google', { body: { credential }, token: auth?.token }));
      },
      async signOut() {
        storage.clear();
        setAuth(null);
        await bootstrap();
      },
      async renew() {
        storage.clear();
        await bootstrap();
      },
    }),
    [auth, error, bootstrap, adopt],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useSession(): Session {
  const session = useContext(Context);
  if (!session) throw new Error('useSession outside SessionProvider');
  return session;
}
