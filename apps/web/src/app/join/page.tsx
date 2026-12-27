'use client';

import { joinCodeSchema } from '@longtail/shared';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Page } from '@/components/Page';
import { Button } from '@/components/ui/Button';

export default function JoinPage() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const valid = joinCodeSchema.safeParse(code).success;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (valid) router.push(`/room/${code}`);
  };

  return (
    <Page title="Join a room" eyebrow="Got a code?" narrow>
      <form onSubmit={submit}>
        <label htmlFor="code" className="label">
          Room code
        </label>
        <input
          id="code"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4))}
          autoFocus
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="····"
          className="num mt-3 block w-full border-b-2 border-signal bg-transparent pb-2 text-7xl tracking-[0.35em] uppercase placeholder:text-mute/40 focus:outline-none"
        />
        <p className="mt-3 min-h-6 text-sm text-mute">{code.length === 4 && !valid ? 'Codes never contain vowels. Check the letters.' : ''}</p>
        <Button type="submit" size="lg" disabled={!valid} className="mt-4">
          Join room
        </Button>
      </form>
    </Page>
  );
}
