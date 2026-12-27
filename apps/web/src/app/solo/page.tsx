'use client';

import { TIERS, type StatsResponse } from '@longtail/shared';
import { SoloGame } from '@/components/game/SoloGame';
import { Curve } from '@/components/Curve';
import { Page } from '@/components/Page';
import { Button } from '@/components/ui/Button';
import { api } from '@/lib/api';
import { useLoad } from '@/lib/hooks';
import { useSession } from '@/lib/session';

export default function SoloPage() {
  const { token } = useSession();
  const stats = useLoad<StatsResponse>((signal) => api('/stats', { token, signal }), [token], Boolean(token));
  return (
    <SoloGame
      mode="solo"
      intro={(start, busy) => (
        <Page title="Solo" eyebrow="Seven rounds, standard rules" narrow>
          <p className="text-lg text-mute">
            Seven prompts from across the bank, easy to hard, with 25 seconds each. Your best score here counts on the
            leaderboard.
          </p>
          <div className="mt-8">
            <Curve plot={110} />
          </div>
          <dl className="mt-8 flex gap-10 border-y border-line py-4">
            <div>
              <dt className="label">Your best</dt>
              <dd className="display text-4xl">{stats.data?.bestScore ?? '—'}</dd>
            </div>
            <div>
              <dt className="label">Games played</dt>
              <dd className="display text-4xl">{stats.data?.games ?? '—'}</dd>
            </div>
            <div>
              <dt className="label">Top tier</dt>
              <dd className="display text-4xl text-signal">{TIERS[5]!.points}</dd>
            </div>
          </dl>
          <Button size="lg" className="mt-8" onClick={start} busy={busy}>
            Start game
          </Button>
        </Page>
      )}
    />
  );
}
