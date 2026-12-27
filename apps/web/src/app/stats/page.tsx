'use client';

import { categoryName, TIERS, type AchievementView, type StatsResponse } from '@longtail/shared';
import { motion } from 'framer-motion';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Page } from '@/components/Page';
import { buttonClass } from '@/components/ui/Button';
import { Empty, ErrorState, Loading } from '@/components/ui/States';
import { api } from '@/lib/api';
import { formatDate, tierColor } from '@/lib/format';
import { useLoad } from '@/lib/hooks';
import { useSession } from '@/lib/session';

function Figure({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="border-b border-line py-4">
      <dt className="label">{label}</dt>
      <dd className="display mt-1 text-5xl">{value}</dd>
      {note && <dd className="mt-1 text-xs text-mute">{note}</dd>}
    </div>
  );
}

/** Six ordered tiers, one measure: a single hue, with the tier named under each column. */
function TierChart({ counts }: { counts: StatsResponse['tierCounts'] }) {
  const [hover, setHover] = useState<number | null>(null);
  const values = TIERS.map((t) => counts[t.id] ?? 0);
  const total = values.reduce((a, b) => a + b, 0);
  const max = Math.max(1, ...values);
  return (
    <figure>
      <div className="flex items-end border-b border-edge" style={{ height: 180 }}>
        {TIERS.map((tier, i) => (
          <button
            key={tier.id}
            type="button"
            className="group relative flex h-full flex-1 cursor-default flex-col items-center justify-end"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(i)}
            onBlur={() => setHover(null)}
            aria-label={`${tier.name}: ${values[i]} answers`}
          >
            {hover === i && (
              <span className="pointer-events-none absolute top-0 z-10 border border-edge bg-raise px-2 py-1 text-xs whitespace-nowrap">
                <strong>{values[i]}</strong> <span className="text-mute">· {total ? Math.round((values[i]! / total) * 100) : 0}% of answers</span>
              </span>
            )}
            <span className="num mb-1 text-xs">{values[i]}</span>
            <motion.span
              className="w-6 rounded-t-[3px] bg-data group-hover:brightness-125"
              initial={{ height: 0 }}
              animate={{ height: values[i] ? Math.max(3, (values[i]! / max) * 130) : 0 }}
              transition={{ delay: i * 0.05, duration: 0.45, ease: 'easeOut' }}
            />
          </button>
        ))}
      </div>
      <figcaption className="flex pt-2">
        {TIERS.map((tier) => (
          <div key={tier.id} className="flex flex-1 flex-col items-center gap-1">
            <span className="h-2 w-2" style={{ background: tierColor(tier.id) }} aria-hidden />
            <span className="text-xs">{tier.name}</span>
          </div>
        ))}
      </figcaption>
    </figure>
  );
}

function CategoryTable({ rows }: { rows: StatsResponse['categories'] }) {
  const max = Math.max(1, ...rows.map((r) => r.averagePoints));
  return (
    <table className="w-full border-t border-line text-sm">
      <thead>
        <tr className="border-b border-line text-left">
          <th className="label py-2 font-medium">Category</th>
          <th className="label py-2 font-medium">Average points per round</th>
          <th className="label w-16 py-2 text-right font-medium">Rounds</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={r.slug} className="border-b border-line hover:bg-raise" title={`${Math.round(r.answerRate * 100)}% of rounds answered`}>
            <th scope="row" className="w-40 py-2 pr-3 text-left font-medium max-sm:w-28">
              {categoryName(r.slug)}
            </th>
            <td className="py-2">
              <span className="flex items-center gap-2">
                <motion.span
                  className="h-3 rounded-r-[3px] bg-data"
                  initial={{ width: 0 }}
                  animate={{ width: `${(r.averagePoints / max) * 85}%` }}
                  transition={{ delay: i * 0.04, duration: 0.45, ease: 'easeOut' }}
                />
                <span className="num">{r.averagePoints}</span>
              </span>
            </td>
            <td className="num py-2 text-right text-mute">{r.rounds}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function StatsPage() {
  const { token } = useSession();
  const stats = useLoad<StatsResponse>((signal) => api('/stats', { token, signal }), [token], Boolean(token));
  const achievements = useLoad<AchievementView[]>((signal) => api('/achievements', { token, signal }), [token], Boolean(token));
  const s = stats.data;
  const earned = achievements.data?.filter((a) => a.earnedAt).length ?? 0;

  return (
    <Page title="Your stats">
      {stats.error ? (
        <ErrorState message={stats.error} onRetry={stats.reload} />
      ) : !s ? (
        <Loading />
      ) : s.games === 0 ? (
        <Empty title="Nothing to measure yet">
          <p>Play a game and your numbers appear here.</p>
          <Link href="/solo" className={buttonClass('primary', 'md', 'mt-5')}>
            Play solo
          </Link>
        </Empty>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-x-8 border-t border-line sm:grid-cols-3 lg:grid-cols-4">
            <Figure label="Games" value={s.games} note={`${s.multiplayerGames} multiplayer`} />
            <Figure label="Best game" value={s.bestScore || '—'} note="Standard rules" />
            <Figure label="Average score" value={s.averageScore} />
            <Figure label="Total points" value={s.totalPoints} />
            <Figure label="Wins" value={s.wins} note={s.multiplayerGames ? `${Math.round((s.wins / s.multiplayerGames) * 100)}% of multiplayer games` : undefined} />
            <Figure label="Answered" value={`${Math.round(s.answerRate * 100)}%`} note="Rounds with an accepted answer" />
            <Figure label="Answer time" value={`${(s.averageTimeMs / 1000).toFixed(1)}s`} note="Average" />
            <Figure label="Best streak" value={s.bestStreak} note={`Daily: ${s.dailyStreak} now, ${s.longestDailyStreak} longest`} />
          </dl>

          <div className="mt-12 grid gap-12 lg:grid-cols-2">
            <section>
              <h2 className="display mb-6 text-3xl">Where your answers land</h2>
              <TierChart counts={s.tierCounts} />
            </section>
            <section>
              <h2 className="display mb-4 text-3xl">By category</h2>
              <CategoryTable rows={s.categories} />
            </section>
          </div>
        </>
      )}

      <section className="mt-14">
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="display text-3xl">Achievements</h2>
          {achievements.data && (
            <span className="num text-mute">
              {earned}/{achievements.data.length}
            </span>
          )}
        </div>
        {achievements.error ? (
          <ErrorState message={achievements.error} onRetry={achievements.reload} />
        ) : !achievements.data ? (
          <Loading />
        ) : (
          <ul className="grid border-t border-line sm:grid-cols-2 sm:gap-x-8 lg:grid-cols-3">
            {achievements.data.map((a) => (
              <li key={a.id} className={`flex items-start gap-3 border-b border-line py-3 ${a.earnedAt ? '' : 'text-mute'}`}>
                <span className={`mt-1.5 h-3 w-3 shrink-0 rotate-45 border ${a.earnedAt ? 'border-cult bg-cult' : 'border-edge'}`} aria-hidden />
                <div>
                  <p className="font-semibold">{a.name}</p>
                  <p className="text-sm text-mute">{a.description}</p>
                  <p className="label mt-1">{a.earnedAt ? formatDate(a.earnedAt) : 'Locked'}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Page>
  );
}
