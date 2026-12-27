'use client';

import type { SettingsPatch, SoloMode } from '@longtail/shared';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useAwayOnExit, useSocket } from '@/lib/socket';
import { useUi } from '@/lib/ui';
import { GameRoom } from './GameRoom';

type Current = { code: string | null; solo: { code: string; mode: string } | null };

/**
 * A single-player mode: its intro screen until a session exists, then the game.
 * A session left running is picked up again.
 */
export function SoloGame({
  mode,
  settings,
  intro,
}: {
  mode: SoloMode;
  settings?: SettingsPatch;
  intro: (start: () => void, busy: boolean) => ReactNode;
}) {
  const { emit, connected, rooms } = useSocket();
  const { toast } = useUi();
  const router = useRouter();
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(false);
  const looked = useRef(false);
  useAwayOnExit(code);

  useEffect(() => {
    if (!connected || looked.current) return;
    looked.current = true;
    void (async () => {
      const current = await emit<'room:resume', Current>('room:resume', {});
      if (current.ok && current.solo?.mode === mode) {
        const attached = await emit('room:resume', { code: current.solo.code });
        if (attached.ok) setCode(current.solo.code);
      }
      setChecked(true);
    })();
  }, [connected, emit, mode]);

  const start = useCallback(async () => {
    setBusy(true);
    const res = await emit<'solo:start', { code: string }>('solo:start', { mode, settings });
    setBusy(false);
    if (!res.ok) return toast(res.error, 'error');
    if (code && code !== res.code) rooms.forget(code);
    setCode(res.code);
  }, [emit, mode, settings, toast, code, rooms]);

  const leave = () => {
    // The daily keeps its progress; other sessions are finished with.
    if (code && mode !== 'daily') void emit('room:leave', { code });
    router.push('/');
  };

  if (code) return <GameRoom code={code} onLeave={leave} onPlayAgain={mode === 'daily' ? undefined : start} />;
  return intro(start, busy || !connected || !checked);
}
