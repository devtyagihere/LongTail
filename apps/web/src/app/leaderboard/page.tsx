'use client';

import type { LeaderboardBoard, LeaderboardEntry, LeaderboardPeriod, LeaderboardResponse } from '@longtail/shared';
import { motion } from 'framer-motion';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Avatar } from '@/components/Avatar';
import { Page } from '@/components/Page';
import { Segmented } from '@/components/ui/Field';
import { Empty, ErrorState, Loading } from '@/components/ui/States';
import { api } from '@/lib/api';
import { useLoad } from '@/lib/hooks';
import { useSession } from '@/lib/session';

const BOARDS: { value: LeaderboardBoard; label: string; unit: string; note: string }[] = [
  { value: 'best', label: 'Best game', unit: 'pts', note: 'Highest score in one game under standard rules (7 rounds, 25 seconds, everything, mixed).' },
  { value: 'total', label: 'Total', unit: 'pts', note: 'Every point from every finished game.' },
  { value: 'wins', label: 'Wins', unit: 'wins', note: 'Multiplayer games won.' },
  { value: 'daily', label: 'Today', unit: 'pts', note: 'Today’s Daily Challenge. Ties go to the faster player.' },
];

function Row({ entry, unit, mine }: { entry: LeaderboardEntry; unit: string; mine: boolean }) {
  return (
    <motion.li initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(entry.rank, 12) * 0.025 }} className={`flex items-center gap-3 border-b border-line py-2.5 ${mine ? 'bg-raise' : ''}`}>
      <span className={`display w-12 text-center text-2xl ${entry.rank <= 3 ? 'text-signal' : 'text-mute'}`}>{entry.rank}</span>
      <Avatar avatar={entry.avatar} size={32} />
      <span className="min-w-0 flex-1 truncate font-semibold">
        {entry.name}
        {mine && <span className="font-normal text-mute"> (you)</span>}
      </span>
      <span className="label hidden sm:block">{entry.games} games</span>
      <span className="num w-24 pr-2 text-right text-xl">
        {entry.value} <span className="label">{unit}</span>
      </span>
    </motion.li>
  );
}

function Leaderboard() {
  const params = useSearchParams();
  const router = useRouter();
  const { token, user } = useSession();
  const board = BOARDS.find((b) => b.value === params.get('board')) ?? BOARDS[0]!;
  const [period, setPeriod] = useState<LeaderboardPeriod>('all');
  const data = useLoad<LeaderboardResponse>((signal) => api(`/leaderboard?board=${board.value}&period=${period}`, { token, signal }), [board.value, period, token]);
  const fresh = data.data?.board === board.value && data.data.period === period ? data.data : null;

  return (
    <Page title="Leaderboard" narrow>
      <div className="space-y-3">
        <Segmented label="Board" value={board.value} onChange={(value) => router.replace(`/leaderboard?board=${value}`, { scroll: false })} options={BOARDS} />
        {board.value !== 'daily' && (
          <div className="max-w-56">
            <Segmented label="Period" value={period} onChange={setPeriod} options={[{ value: 'all', label: 'All time' }, { value: 'week', label: '7 days' }]} />
          </div>
        )}
        <p className="text-sm text-mute">{board.note}</p>
      </div>

      <div className="mt-6">
        {data.error ? (
          <ErrorState message={data.error} onRetry={data.reload} />
        ) : !fresh ? (
          <Loading />
        ) : fresh.entries.length === 0 ? (
          <Empty title="Nothing here yet">
            <p>Finish a game and your name can be first.</p>
          </Empty>
        ) : (
          <>
            <ol className="border-t border-line">
              {fresh.entries.map((entry) => (
                <Row key={entry.userId} entry={entry} unit={board.unit} mine={entry.userId === user?.id} />
              ))}
            </ol>
            {fresh.you && !fresh.entries.some((e) => e.userId === fresh.you!.userId) && (
              <ol className="mt-4 border-t border-edge">
                <Row entry={fresh.you} unit={board.unit} mine />
              </ol>
            )}
          </>
        )}
      </div>
    </Page>
  );
}

export default function LeaderboardPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Leaderboard />
    </Suspense>
  );
}
