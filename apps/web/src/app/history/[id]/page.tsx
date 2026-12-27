'use client';

import { categoryShort, type MatchDetail } from '@longtail/shared';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Avatar } from '@/components/Avatar';
import { ReportDialog } from '@/components/game/ReportDialog';
import { Page } from '@/components/Page';
import { TierTag } from '@/components/TierTag';
import { Button, buttonClass } from '@/components/ui/Button';
import { ErrorState, Loading } from '@/components/ui/States';
import { api } from '@/lib/api';
import { formatDate, MODE_NAMES, ordinal, tierColor } from '@/lib/format';
import { useLoad } from '@/lib/hooks';
import { useSession } from '@/lib/session';

export default function MatchPage() {
  const { id } = useParams<{ id: string }>();
  const { token, user } = useSession();
  const match = useLoad<MatchDetail>((signal) => api(`/history/${encodeURIComponent(id)}`, { token, signal }), [id, token], Boolean(token));
  const [reporting, setReporting] = useState<string | null>(null);
  const m = match.data;

  if (match.error) {
    return (
      <Page title="Game" narrow>
        <ErrorState message={match.error} onRetry={match.reload}>
          <Link href="/history" className={buttonClass('secondary')}>
            Back to history
          </Link>
        </ErrorState>
      </Page>
    );
  }
  if (!m) return <Loading />;

  return (
    <Page title={`${m.score} pts`} eyebrow={`${MODE_NAMES[m.mode]} · ${formatDate(m.finishedAt)}${m.players > 1 ? ` · ${ordinal(m.rank)} of ${m.players}` : ''}`} narrow>
      {m.players > 1 && (
        <section className="mb-10">
          <h2 className="label mb-2">Standings</h2>
          <ol className="border-t border-line">
            {m.standings.map((s) => (
              <li key={s.playerId} className={`flex items-center gap-3 border-b border-line py-2.5 ${s.playerId === user?.id ? 'bg-raise' : ''}`}>
                <span className="display w-10 text-center text-2xl text-mute">{s.rank}</span>
                <Avatar avatar={s.avatar} size={30} />
                <span className="min-w-0 flex-1 truncate font-semibold">{s.name}</span>
                <span className="num text-xl">{s.score}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section>
        <h2 className="label mb-2">Your rounds</h2>
        <ol className="border-t border-line">
          {m.answers.map((a) => (
            <li key={a.round} className="flex items-start gap-3 border-b border-line py-3">
              <span className="num w-6 pt-0.5 text-xs text-mute">{a.round}</span>
              <div className="min-w-0 flex-1">
                <p className="label">{categoryShort(a.category)}</p>
                <p className="text-mute">{a.prompt}</p>
                <p className="mt-1 flex flex-wrap items-center gap-x-3 font-semibold">
                  {a.answer ?? '—'} <TierTag tier={a.tier} />
                </p>
              </div>
              <div className="text-right">
                <p className="num text-lg" style={{ color: tierColor(a.tier) }}>
                  +{a.points}
                </p>
                <Button variant="ghost" size="sm" onClick={() => setReporting(a.questionId)} aria-label={`Report round ${a.round}`}>
                  Report
                </Button>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <Link href="/history" className="mt-6 inline-block text-sm text-mute underline underline-offset-4 hover:text-bone">
        Back to history
      </Link>
      <ReportDialog open={reporting !== null} onClose={() => setReporting(null)} questionId={reporting ?? ''} />
    </Page>
  );
}
