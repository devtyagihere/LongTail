'use client';

import { DEFAULT_SETTINGS, mergeSettings, type SettingsPatch } from '@longtail/shared';
import { useState } from 'react';
import { SettingsForm } from '@/components/game/SettingsForm';
import { SoloGame } from '@/components/game/SoloGame';
import { Page } from '@/components/Page';
import { Button } from '@/components/ui/Button';

export default function PracticePage() {
  const [patch, setPatch] = useState<SettingsPatch>({});
  const settings = mergeSettings(DEFAULT_SETTINGS, patch);
  return (
    <SoloGame
      mode="practice"
      settings={patch}
      intro={(start, busy) => (
        <Page title="Practice" eyebrow="No clock, no scoreboard" narrow>
          <p className="mb-8 text-lg text-mute">
            Take as long as you like, give up whenever you want and study the full answer list. Nothing is recorded.
          </p>
          <SettingsForm variant="practice" value={settings} onChange={(next) => setPatch((p) => ({ ...p, ...next }))} />
          <Button size="lg" className="mt-8" onClick={start} busy={busy}>
            Start practising
          </Button>
        </Page>
      )}
    />
  );
}
