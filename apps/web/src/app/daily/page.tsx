'use client';

import type { DailyStatus, LeaderboardResponse, TierId } from '@longtail/shared';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Avatar } from '@/components/Avatar';
import { ShareButtons } from '@/components/game/ShareButtons';
import { SoloGame } from '@/components/game/SoloGame';
import { Page } from '@/components/Page';
import { Button, buttonClass } from '@/components/ui/Button';
import { ErrorState, Loading } from '@/components/ui/States';
import { api } from '@/lib/api';
import { formatDuration, tierColor } from '@/lib/format';
import { useLoad } from '@/lib/hooks';
import { useSession } from '@/lib/session';

function DailyIntro({ start, busy }: { start: () => void; busy: boolean }) {
  const { token } = useSession();
  const status = useLoad<DailyStatus>((signal) => api('/daily', { token, signal }), [token], Boolean(token));
  const board = useLoad<LeaderboardResponse>((signal) => api('/leaderboard?board=daily', { token, signal }), [token], Boolean(token));
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  if (status.error) {
    return (
      <Page title="Daily" narrow>
        <ErrorState message={status.error} onRetry={status.reload} />
      </Page>
    );
  }
  const data = status.data;
  if (!data) return <Loading label="Fetching today’s challenge" />;
  const resets = now ? formatDuration(data.resetsAt - now) : '';

  return (
    <Page title={`Daily #${data.number}`} eyebrow={`Challenge for ${data.date} (UTC)`} narrow>
      {data.state === 'done' ? (
        <>
          <p className="display text-[8rem] leading-none text-signal">
            {data.score}
            <span className="label ml-3 align-middle">points today</span>
          </p>
          <div className="mt-4 flex h-20 items-end gap-1" aria-label="Your rarity round by round">
            {data.marks.map((mark, i) => (
              <div key={i} className="max-w-14 flex-1" style={{ height: mark ? 12 + mark * 11 : 5, background: tierColor((mark || null) as TierId | null) }} />
            ))}
          </div>
          <p className="mt-6 text-mute">
            {data.streak > 1 ? `${data.streak} days in a row. ` : ''}Next challenge in <span className="num text-bone">{resets}</span>.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <ShareButtons
              data={{ title: `Daily #${data.number}`, score: data.score ?? 0, marks: data.marks as (TierId | 0)[], url: typeof window === 'undefined' ? '' : window.location.origin }}
            />
            <Link href="/solo" className={buttonClass('primary')}>
              Keep playing
            </Link>
          </div>
        </>
      ) : (
        <>
          <p className="text-lg text-mute">
            Seven prompts, the same for everyone in the world today, and one attempt. Your answers are saved as you go, but
            a round left open keeps its clock running.
          </p>
          <p className="mt-4 text-mute">
            New challenge in <span className="num text-bone">{resets}</span>
            {data.players > 0 && ` · ${data.players} finished today`}
            {data.streak > 0 && ` · your streak: ${data.streak}`}
          </p>
          <Button size="lg" className="mt-8" onClick={start} busy={busy}>
            {data.state === 'in-progress' ? `Resume at round ${Math.min(data.roundsPlayed + 1, data.totalRounds)}` : 'Start today’s challenge'}
          </Button>
        </>
      )}

      <section className="mt-12">
        <div className="flex items-baseline justify-between border-b border-line pb-2">
          <h2 className="label">Today’s leaderboard</h2>
          <Link href="/leaderboard?board=daily" className="text-sm text-mute underline underline-offset-4 hover:text-bone">
            Full table
          </Link>
        </div>
        {board.data && board.data.entries.length === 0 && <p className="py-4 text-mute">Nobody has finished yet. Set the mark.</p>}
        <ol>
          {board.data?.entries.slice(0, 5).map((e) => (
            <li key={e.userId} className="flex items-center gap-3 border-b border-line py-2">
              <span className="num w-6 text-mute">{e.rank}</span>
              <Avatar avatar={e.avatar} size={26} />
              <span className="min-w-0 flex-1 truncate">{e.name}</span>
              <span className="num">{e.value}</span>
            </li>
          ))}
        </ol>
      </section>
    </Page>
  );
}

export default function DailyPage() {
  return <SoloGame mode="daily" intro={(start, busy) => <DailyIntro start={start} busy={busy} />} />;
}
