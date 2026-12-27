'use client';

import { AVATAR_COLORS, AVATAR_SHAPES, nameSchema, type AppConfig, type Avatar as AvatarValue } from '@longtail/shared';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Avatar } from '@/components/Avatar';
import { Page } from '@/components/Page';
import { Button } from '@/components/ui/Button';
import { Field, inputClass, Toggle } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { Loading } from '@/components/ui/States';
import { api } from '@/lib/api';
import { useLoad } from '@/lib/hooks';
import { setPrefs, usePrefs } from '@/lib/prefs';
import { useSession } from '@/lib/session';
import { useUi } from '@/lib/ui';

interface GoogleIdentity {
  accounts: {
    id: {
      initialize(options: { client_id: string; callback: (response: { credential: string }) => void }): void;
      renderButton(element: HTMLElement, options: Record<string, string>): void;
    };
  };
}

function GoogleSignIn({ clientId }: { clientId: string }) {
  const { signInWithGoogle } = useSession();
  const { toast } = useUi();
  const slot = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const signIn = useRef(signInWithGoogle);
  signIn.current = signInWithGoogle;

  useEffect(() => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onerror = () => setFailed(true);
    script.onload = () => {
      const google = (window as unknown as { google?: GoogleIdentity }).google;
      if (!google || !slot.current) return setFailed(true);
      google.accounts.id.initialize({
        client_id: clientId,
        callback: ({ credential }) => {
          signIn
            .current(credential)
            .then(() => toast('Signed in. Your progress is now tied to your Google account.', 'success'))
            .catch((err: Error) => toast(err.message, 'error'));
        },
      });
      google.accounts.id.renderButton(slot.current, { theme: 'filled_black', size: 'large', shape: 'square', text: 'continue_with' });
    };
    document.head.appendChild(script);
    return () => script.remove();
  }, [clientId, toast]);

  if (failed) return <p className="text-sm text-bad">Google sign-in could not load. Check your connection or ad blocker.</p>;
  return <div ref={slot} className="min-h-11" />;
}

export default function ProfilePage() {
  const { user, updateProfile, signOut } = useSession();
  const { toast } = useUi();
  const { muted } = usePrefs();
  const config = useLoad<AppConfig>((signal) => api('/config', { signal }), []);
  /** null until the player types, so the field always shows the saved name first. */
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);

  if (!user) return <Loading />;
  const name = draft ?? user.name;

  const save = async (changes: { name?: string; avatar?: AvatarValue }) => {
    setSaving(true);
    try {
      await updateProfile(changes);
      if (changes.name) {
        setDraft(null);
        toast('Name saved', 'success');
      }
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = nameSchema.safeParse(name);
    if (!parsed.success) return setProblem(parsed.error.issues[0]!.message);
    setProblem(null);
    void save({ name: parsed.data });
  };

  return (
    <Page title="You" eyebrow={user.isGuest ? 'Playing as a guest' : 'Signed in with Google'} narrow>
      <div className="flex items-center gap-5">
        <Avatar avatar={user.avatar} size={88} />
        <form onSubmit={submit} className="min-w-0 flex-1">
          <div className="flex items-end gap-3">
            <div className="min-w-0 flex-1">
              <Field label="Display name">
                <input className={inputClass} value={name} onChange={(e) => setDraft(e.target.value)} maxLength={20} aria-invalid={Boolean(problem)} />
              </Field>
            </div>
            <Button type="submit" busy={saving} disabled={name.trim() === user.name}>
              Save
            </Button>
          </div>
          <p className="mt-1 min-h-5 text-sm text-bad" role="alert">
            {problem}
          </p>
        </form>
      </div>

      <div className="mt-8 space-y-6">
        <Field group label="Shape">
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Avatar shape">
            {AVATAR_SHAPES.map((shape) => (
              <button key={shape} type="button" role="radio" aria-checked={user.avatar.shape === shape} aria-label={shape} onClick={() => void save({ avatar: { ...user.avatar, shape } })} className={`border-2 p-1 transition-transform hover:scale-105 ${user.avatar.shape === shape ? 'border-bone' : 'border-transparent'}`}>
                <Avatar avatar={{ shape, color: user.avatar.color }} size={44} />
              </button>
            ))}
          </div>
        </Field>
        <Field group label="Colour">
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Avatar colour">
            {AVATAR_COLORS.map((color) => (
              <button key={color} type="button" role="radio" aria-checked={user.avatar.color === color} aria-label={color} onClick={() => void save({ avatar: { ...user.avatar, color } })} className={`h-10 w-10 border-2 transition-transform hover:scale-105 ${user.avatar.color === color ? 'border-bone' : 'border-transparent'}`} style={{ background: color }} />
            ))}
          </div>
        </Field>
        <div className="border-y border-line">
          <Toggle label="Sound effects" checked={!muted} onChange={(on) => setPrefs({ muted: !on })} />
        </div>
      </div>

      <section className="mt-10">
        <h2 className="display text-3xl">Account</h2>
        {user.isGuest ? (
          <>
            <p className="mt-2 text-mute">
              You do not need an account. Your games are saved to this browser.
              {config.data?.googleClientId ? ' Sign in to keep them if you switch devices.' : ''}
            </p>
            {config.data?.googleClientId && (
              <div className="mt-4">
                <GoogleSignIn clientId={config.data.googleClientId} />
              </div>
            )}
          </>
        ) : (
          <p className="mt-2 text-mute">Your history and achievements follow your Google account.</p>
        )}
        <Button variant="danger" className="mt-5" onClick={() => setConfirming(true)}>
          {user.isGuest ? 'Start over as a new guest' : 'Sign out'}
        </Button>
      </section>

      <Modal open={confirming} onClose={() => setConfirming(false)} title={user.isGuest ? 'Start over?' : 'Sign out?'}>
        <p className="text-mute">
          {user.isGuest
            ? 'This browser forgets your guest account, with its history and achievements. It cannot be undone.'
            : 'You will continue as a new guest. Sign in again to get your history back.'}
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="secondary" onClick={() => setConfirming(false)}>
            Cancel
          </Button>
          <Button
            onClick={async () => {
              setConfirming(false);
              await signOut();
              toast('You are now a fresh guest.');
            }}
          >
            {user.isGuest ? 'Start over' : 'Sign out'}
          </Button>
        </div>
      </Modal>
    </Page>
  );
}
