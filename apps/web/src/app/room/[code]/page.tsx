'use client';

import { joinCodeSchema } from '@longtail/shared';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { GameRoom } from '@/components/game/GameRoom';
import { buttonClass } from '@/components/ui/Button';
import { ErrorState, Loading } from '@/components/ui/States';
import { useAwayOnExit, useSocket } from '@/lib/socket';

export default function RoomPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const { emit, socket } = useSocket();
  const parsed = joinCodeSchema.safeParse(params.code);
  const code = parsed.success ? parsed.data : null;
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const join = useCallback(async () => {
    if (!code) return;
    setError(null);
    const res = await emit('room:join', { code });
    if (res.ok) setJoined(true);
    else setError(res.error);
  }, [code, emit]);

  useEffect(() => {
    if (socket) void join();
  }, [socket, join]);

  useAwayOnExit(joined ? code : null);

  const leave = async () => {
    if (code) await emit('room:leave', { code });
    router.push('/');
  };

  if (!code || error) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-16">
        <ErrorState message={error ?? 'Room codes are 4 letters, like BRKT.'} onRetry={code ? () => void join() : undefined}>
          <Link href="/join" className={buttonClass('secondary')}>
            Enter a code
          </Link>
        </ErrorState>
      </main>
    );
  }
  if (!joined) return <Loading label={`Joining room ${code}`} />;
  return <GameRoom code={code} onLeave={leave} />;
}
