'use client';

import type { MatchSummary } from '@longtail/shared';
import Link from 'next/link';
import { Page } from '@/components/Page';
import { buttonClass } from '@/components/ui/Button';
import { Empty, ErrorState, Loading } from '@/components/ui/States';
import { api } from '@/lib/api';
import { formatDate, MODE_NAMES, ordinal } from '@/lib/format';
import { useLoad } from '@/lib/hooks';
import { useSession } from '@/lib/session';

export default function HistoryPage() {
  const { token } = useSession();
  const history = useLoad<MatchSummary[]>((signal) => api('/history', { token, signal }), [token], Boolean(token));

  return (
    <Page title="History" eyebrow="Your last 50 games" narrow>
      {history.error ? (
        <ErrorState message={history.error} onRetry={history.reload} />
      ) : !history.data ? (
        <Loading />
      ) : history.data.length === 0 ? (
        <Empty title="No games yet">
          <p>Finished games show up here with every answer you gave.</p>
          <Link href="/solo" className={buttonClass('primary', 'md', 'mt-5')}>
            Play your first
          </Link>
        </Empty>
      ) : (
        <ul className="border-t border-line">
          {history.data.map((m) => (
            <li key={m.id} className="border-b border-line">
              <Link href={`/history/${m.id}`} className="group flex items-center gap-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {MODE_NAMES[m.mode]}
                    {m.format === 'fuse' && ' · Fuse'}
                  </p>
                  <p className="label mt-0.5">{formatDate(m.finishedAt)}</p>
                </div>
                {m.players > 1 && (
                  <span className="text-right text-sm text-mute">
                    <span className={m.rank === 1 ? 'text-signal' : ''}>
                      {ordinal(m.rank)} of {m.players}
                    </span>
                    {m.winnerName && m.rank !== 1 && <span className="block text-xs">{m.winnerName} won</span>}
                  </span>
                )}
                <span className="num w-20 text-right text-2xl">{m.score}</span>
                <span className="text-mute transition-transform group-hover:translate-x-1 group-hover:text-signal" aria-hidden>
                  →
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
