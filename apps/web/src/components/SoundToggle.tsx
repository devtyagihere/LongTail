'use client';

import { setPrefs, usePrefs } from '@/lib/prefs';
import { sfx } from '@/lib/sound';

export function SoundToggle() {
  const { muted } = usePrefs();
  return (
    <button
      type="button"
      onClick={() => {
        setPrefs({ muted: !muted });
        if (muted) sfx.lock();
      }}
      aria-pressed={muted}
      aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
      title={muted ? 'Sound is off' : 'Sound is on'}
      className="grid h-9 w-9 place-items-center text-mute hover:text-bone"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <path d="M4 9v6h4l5 5V4L8 9H4Z" />
        {muted ? <path d="M17 9l5 6m0-6l-5 6" /> : <path d="M16.5 8.5a5 5 0 0 1 0 7M19.5 6a9 9 0 0 1 0 12" />}
      </svg>
    </button>
  );
}
