'use client';

import { AnimatePresence, motion } from 'framer-motion';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useSession } from '@/lib/session';
import { useSocket } from '@/lib/socket';
import { unlockAudio } from '@/lib/sound';
import { useUi } from '@/lib/ui';
import { Avatar } from './Avatar';
import { Logo } from './Logo';
import { SoundToggle } from './SoundToggle';

const LINKS = [
  { href: '/leaderboard', label: 'Leaderboard' },
  { href: '/history', label: 'History' },
  { href: '/stats', label: 'Stats' },
  { href: '/how-to-play', label: 'How to play' },
];

/** Site header and the connection banner. */
export function Chrome() {
  const { focus } = useUi();
  const { user } = useSession();
  const path = usePathname();
  const [menu, setMenu] = useState(false);

  useEffect(() => setMenu(false), [path]);
  useEffect(() => {
    const wake = () => unlockAudio();
    window.addEventListener('pointerdown', wake, { once: true });
    return () => window.removeEventListener('pointerdown', wake);
  }, []);

  const link = (href: string, label: string) => (
    <Link
      key={href}
      href={href}
      aria-current={path === href ? 'page' : undefined}
      className={`text-sm font-medium transition-colors ${path === href ? 'text-bone' : 'text-mute hover:text-bone'}`}
    >
      {label}
    </Link>
  );

  return (
    <>
      <ConnectionBanner />
      {!focus && (
        <header className="border-b border-line">
          <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 sm:px-8">
            <Link href="/" aria-label="Longtail home">
              <Logo />
            </Link>
            <nav className="ml-6 hidden gap-6 md:flex" aria-label="Main">
              {LINKS.map((l) => link(l.href, l.label))}
            </nav>
            <div className="ml-auto flex items-center gap-1">
              <SoundToggle />
              {user && (
                <Link href="/profile" className="flex items-center gap-2 px-2 py-1 hover:bg-raise" aria-label={`Profile: ${user.name}`}>
                  <Avatar avatar={user.avatar} size={28} />
                  <span className="hidden max-w-32 truncate text-sm font-medium sm:block">{user.name}</span>
                </Link>
              )}
              <button
                type="button"
                className="grid h-9 w-9 place-items-center md:hidden"
                onClick={() => setMenu((m) => !m)}
                aria-expanded={menu}
                aria-label="Menu"
              >
                <svg width="20" height="20" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="2" aria-hidden>
                  {menu ? <path d="M4 4l12 12M16 4L4 16" /> : <path d="M2 6h16M2 14h16" />}
                </svg>
              </button>
            </div>
          </div>
          <AnimatePresence>
            {menu && (
              <motion.nav
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden border-t border-line md:hidden"
                aria-label="Main"
              >
                <div className="flex flex-col gap-4 px-4 py-4">{LINKS.map((l) => link(l.href, l.label))}</div>
              </motion.nav>
            )}
          </AnimatePresence>
        </header>
      )}
    </>
  );
}

function ConnectionBanner() {
  const { error, retry, user } = useSession();
  const { connected } = useSocket();
  const [late, setLate] = useState(false);

  // Brief blips are not worth a banner.
  useEffect(() => {
    if (connected) return setLate(false);
    const id = setTimeout(() => setLate(true), 1800);
    return () => clearTimeout(id);
  }, [connected]);

  if (error && !user) {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-center gap-3 bg-bad px-4 py-2 text-sm font-medium text-ink">
        {error}
        <button type="button" onClick={retry} className="underline underline-offset-4">
          Try again
        </button>
      </div>
    );
  }
  if (!late || !user) return null;
  return (
    <div role="status" className="sticky top-0 z-40 bg-cult px-4 py-1.5 text-center text-sm font-medium text-ink">
      <span className="blink mr-2">●</span>Reconnecting to the game server…
    </div>
  );
}
