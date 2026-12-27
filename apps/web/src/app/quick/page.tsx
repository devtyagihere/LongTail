'use client';

import type { GameFormat, PublicRoomInfo } from '@longtail/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Page } from '@/components/Page';
import { Button, buttonClass } from '@/components/ui/Button';
import { Empty, ErrorState, Loading } from '@/components/ui/States';
import { api } from '@/lib/api';
import { useLoad } from '@/lib/hooks';
import { useSocket } from '@/lib/socket';
import { useUi } from '@/lib/ui';

const FORMATS: { format: GameFormat; title: string; text: string }[] = [
  { format: 'rounds', title: 'Rounds', text: 'Seven prompts, everyone answers at once, matching answers clash.' },
  { format: 'fuse', title: 'Fuse', text: 'Take turns under a hidden fuse. Two lives, last one standing.' },
];

export default function QuickPage() {
  const router = useRouter();
  const { emit, connected } = useSocket();
  const { toast } = useUi();
  const [busy, setBusy] = useState<GameFormat | null>(null);
  const rooms = useLoad<PublicRoomInfo[]>((signal) => api('/rooms/public', { signal }), []);
  const { reload } = rooms;

  useEffect(() => {
    const id = setInterval(reload, 4000);
    return () => clearInterval(id);
  }, [reload]);

  const quick = async (format: GameFormat) => {
    setBusy(format);
    const res = await emit<'match:quick', { code: string }>('match:quick', { format });
    setBusy(null);
    if (res.ok) router.push(`/room/${res.code}`);
    else toast(res.error, 'error');
  };

  return (
    <Page title="Quick play" eyebrow="Public games" narrow>
      <div className="divide-y divide-line border-y border-line">
        {FORMATS.map((f) => (
          <div key={f.format} className="flex flex-wrap items-center justify-between gap-4 py-5">
            <div>
              <h2 className="display text-3xl">{f.title}</h2>
              <p className="mt-1 text-sm text-mute">{f.text}</p>
            </div>
            <Button onClick={() => quick(f.format)} busy={busy === f.format} disabled={!connected || busy !== null}>
              Find a game
            </Button>
          </div>
        ))}
      </div>

      <section className="mt-10">
        <h2 className="label mb-2">Open games right now</h2>
        {rooms.error ? (
          <ErrorState message={rooms.error} onRetry={reload} />
        ) : !rooms.data ? (
          <Loading />
        ) : rooms.data.length === 0 ? (
          <Empty title="Nobody is waiting">
            <p>Start one with “Find a game” and it appears here for others to join.</p>
          </Empty>
        ) : (
          <ul className="border-t border-line">
            {rooms.data.map((r) => (
              <li key={r.code} className="flex items-center gap-4 border-b border-line py-3">
                <span className="num w-16 text-signal">{r.code}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{r.hostName}’s game</p>
                  <p className="label">
                    {r.format} · {r.phase === 'lobby' ? 'waiting' : r.totalRounds ? `round ${r.round} of ${r.totalRounds}` : 'in play'}
                  </p>
                </div>
                <span className="num text-sm text-mute">
                  {r.players}/{r.maxPlayers}
                </span>
                <Link href={`/room/${r.code}`} className={buttonClass('secondary', 'sm')}>
                  Join
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Page>
  );
}
