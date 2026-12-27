'use client';

import { DEFAULT_SETTINGS, mergeSettings, settingsPatchSchema, type SettingsPatch } from '@longtail/shared';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { SettingsForm } from '@/components/game/SettingsForm';
import { SoloGame } from '@/components/game/SoloGame';
import { Page } from '@/components/Page';
import { Button } from '@/components/ui/Button';
import { getPrefs, setPrefs, usePrefs } from '@/lib/prefs';
import { useSocket } from '@/lib/socket';
import { useUi } from '@/lib/ui';

function CustomIntro({ patch, onChange, start, busy }: { patch: SettingsPatch; onChange: (p: SettingsPatch) => void; start: () => void; busy: boolean }) {
  const { emit } = useSocket();
  const { toast } = useUi();
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const settings = mergeSettings(DEFAULT_SETTINGS, patch);

  const createRoom = async () => {
    setCreating(true);
    const res = await emit<'room:create', { code: string }>('room:create', { settings: patch });
    setCreating(false);
    if (res.ok) router.push(`/room/${res.code}`);
    else toast(res.error, 'error');
  };

  return (
    <Page title="Custom game" eyebrow="Your rules" narrow>
      <SettingsForm variant="solo" value={settings} onChange={onChange} />
      <div className="mt-10 flex flex-wrap gap-3 border-t border-line pt-6">
        <Button size="lg" onClick={start} busy={busy}>
          Play solo
        </Button>
        <Button size="lg" variant="secondary" onClick={createRoom} busy={creating}>
          Create a room with these rules
        </Button>
      </div>
    </Page>
  );
}

export default function CustomPage() {
  usePrefs(); // re-render once stored settings are readable
  const [edited, setEdited] = useState<SettingsPatch | null>(null);
  const stored = settingsPatchSchema.safeParse(typeof window === 'undefined' ? {} : (getPrefs().custom ?? {}));
  const patch = edited ?? (stored.success ? stored.data : {});
  const change = (next: SettingsPatch) => {
    const merged = { ...patch, ...next };
    setEdited(merged);
    setPrefs({ custom: merged });
  };
  return <SoloGame mode="custom" settings={patch} intro={(start, busy) => <CustomIntro patch={patch} onChange={change} start={start} busy={busy} />} />;
}
