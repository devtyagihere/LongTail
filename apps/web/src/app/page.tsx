'use client';

import { joinCodeSchema, type DailyStatus, type PublicRoomInfo, type TierId } from '@longtail/shared';
import { AnimatePresence, motion } from 'framer-motion';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Curve } from '@/components/Curve';
import { Button, buttonClass } from '@/components/ui/Button';
import { api } from '@/lib/api';
import { formatDuration } from '@/lib/format';
import { useLoad } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { useSocket } from '@/lib/socket';
import { useUi } from '@/lib/ui';

const DEMOS: { prompt: string; picks: [string, TierId][] }[] = [
  { prompt: 'Name a country that borders France', picks: [['Spain', 1], ['Luxembourg', 3], ['Suriname', 6]] },
  { prompt: 'Name a noble gas', picks: [['Helium', 1], ['Krypton', 3], ['Oganesson', 6]] },
  { prompt: 'Name one of Snow White’s dwarfs', picks: [['Grumpy', 1], ['Sneezy', 3], ['Bashful', 6]] },
  { prompt: 'Name a moon of Jupiter', picks: [['Europa', 1], ['Callisto', 3], ['Amalthea', 5]] },
];

function Demo() {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setIndex((i) => (i + 1) % DEMOS.length), 5200);
    return () => clearInterval(id);
  }, []);
  const demo = DEMOS[index]!;
  return (
    <div className="mt-10">
      <div className="flex h-7 items-center gap-3 overflow-hidden">
        <span className="label !text-signal">e.g.</span>
        <AnimatePresence mode="wait">
          <motion.p key={demo.prompt} initial={{ y: 18, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -18, opacity: 0 }} className="truncate font-medium">
            {demo.prompt}
          </motion.p>
        </AnimatePresence>
      </div>
      <div className="mt-8">
        <Curve plot={150} markers={demo.picks.map(([label, tier]) => ({ id: `${index}-${label}`, label, tier }))} />
      </div>
    </div>
  );
}

function ModeRow({ number, title, detail, aside, onClick, href }: { number: string; title: string; detail: string; aside?: ReactNode; onClick?: () => void; href?: string }) {
  const body = (
    <>
      <span className="num w-7 shrink-0 text-xs text-mute group-hover:text-signal">{number}</span>
      <span className="min-w-0 flex-1">
        <span className="display block text-3xl transition-transform duration-200 group-hover:translate-x-1">{title}</span>
        <span className="mt-1 block text-sm text-mute">{detail}</span>
      </span>
      {aside}
      <span className="text-xl text-mute transition-[transform,color] duration-200 group-hover:translate-x-1 group-hover:text-signal" aria-hidden>
        →
      </span>
    </>
  );
  const cls = 'group relative flex w-full items-center gap-3 py-4 text-left before:absolute before:inset-y-2 before:-left-4 before:w-[3px] before:bg-signal before:opacity-0 hover:before:opacity-100';
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      {body}
    </button>
  );
}

function RoomRow() {
  const router = useRouter();
  const { emit } = useSocket();
  const { toast } = useUi();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  const create = async () => {
    setBusy(true);
    const res = await emit<'room:create', { code: string }>('room:create', {});
    setBusy(false);
    if (res.ok) router.push(`/room/${res.code}`);
    else toast(res.error, 'error');
  };
  const join = (event: FormEvent) => {
    event.preventDefault();
    const parsed = joinCodeSchema.safeParse(code);
    if (parsed.success) router.push(`/room/${parsed.data}`);
    else toast('Room codes are 4 letters.', 'error');
  };

  return (
    <div className="flex gap-3 py-4">
      <span className="num w-7 shrink-0 pt-2 text-xs text-mute">04</span>
      <div className="min-w-0 flex-1">
        <h3 className="display text-3xl">Play with friends</h3>
        <p className="mt-1 text-sm text-mute">Make a private room, or type a friend’s code.</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button onClick={create} busy={busy} size="md">
            Create room
          </Button>
          <form onSubmit={join} className="flex items-center gap-2">
            <label htmlFor="home-code" className="sr-only">
              Room code
            </label>
            <input
              id="home-code"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4))}
              placeholder="CODE"
              autoComplete="off"
              className="num h-11 w-28 border border-line bg-panel px-3 text-center text-lg tracking-[0.25em] uppercase placeholder:text-mute/50 focus:border-signal focus:outline-none"
            />
            <button type="submit" disabled={code.length !== 4} className={buttonClass('secondary', 'md')}>
              Join
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

/** Offers a way back into anything left running. */
function Resume() {
  const { emit, connected } = useSocket();
  const [current, setCurrent] = useState<{ code: string | null; solo: { mode: string } | null } | null>(null);

  useEffect(() => {
    if (!connected) return;
    void emit<'room:resume', { code: string | null; solo: { code: string; mode: string } | null }>('room:resume', {}).then((res) => {
      if (res.ok) setCurrent(res);
    });
  }, [connected, emit]);

  if (!current || (!current.code && !current.solo)) return null;
  return (
    <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="mt-4 space-y-2">
      {current.code && (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-signal px-4 py-3">
          <p>
            You still have a seat in room <span className="num text-signal">{current.code}</span>.
          </p>
          <div className="flex gap-2">
            <Link href={`/room/${current.code}`} className={buttonClass('primary', 'sm')}>
              Rejoin
            </Link>
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                await emit('room:leave', { code: current.code! });
                setCurrent({ ...current, code: null });
              }}
            >
              Leave
            </Button>
          </div>
        </div>
      )}
      {current.solo && (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-line px-4 py-3">
          <p>You have a game in progress.</p>
          <Link href={`/${current.solo.mode}`} className={buttonClass('secondary', 'sm')}>
            Resume
          </Link>
        </div>
      )}
    </motion.div>
  );
}

export default function Home() {
  const { token } = useSession();
  const router = useRouter();
  const daily = useLoad<DailyStatus>((signal) => api('/daily', { token, signal }), [token], Boolean(token));
  const rooms = useLoad<PublicRoomInfo[]>((signal) => api('/rooms/public', { signal }), []);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const status = daily.data;
  const waiting = rooms.data?.reduce((sum, r) => sum + r.players, 0) ?? 0;

  return (
    <main className="mx-auto max-w-6xl px-4 pb-20 sm:px-8">
      <Resume />
      <div className="grid gap-12 pt-10 lg:grid-cols-[1.1fr_1fr] lg:gap-20 lg:pt-16">
        <section>
          <p className="label">The trivia game where the obvious answer loses</p>
          <h1 className="display mt-4 text-[clamp(3.25rem,9vw,6.5rem)]">
            Name what <span className="text-signal">nobody else</span> will.
          </h1>
          <p className="mt-6 max-w-lg text-lg text-mute">
            Seven prompts, 25 seconds each. Any correct answer counts, but the rarer yours is, the further down the tail you
            score.
          </p>
          <Demo />
        </section>

        <section aria-label="Ways to play" className="border-t border-line lg:border-t-0">
          <h2 className="label border-b border-line py-3">Choose how to play</h2>
          <div className="divide-y divide-line border-b border-line">
            <ModeRow
              number="01"
              href="/daily"
              title="Daily Challenge"
              detail={
                status
                  ? status.state === 'done'
                    ? `Done for today: ${status.score} points.`
                    : status.state === 'in-progress'
                      ? `In progress: round ${status.roundsPlayed + 1} of ${status.totalRounds}.`
                      : 'Same seven prompts for everyone. One attempt.'
                  : 'Same seven prompts for everyone. One attempt.'
              }
              aside={
                status && now ? (
                  <span className="hidden text-right sm:block">
                    <span className="label block">#{status.number}</span>
                    <span className="num text-xs text-mute">{formatDuration(status.resetsAt - now)}</span>
                  </span>
                ) : null
              }
            />
            <ModeRow number="02" href="/solo" title="Solo" detail="Seven rounds, you against the curve." />
            <ModeRow
              number="03"
              onClick={() => router.push('/quick')}
              title="Quick Play"
              detail="Jump into a public game."
              aside={
                waiting > 0 ? (
                  <span className="label flex items-center gap-2 !text-scarce">
                    <span className="blink h-2 w-2 bg-scarce" />
                    {waiting} playing
                  </span>
                ) : null
              }
            />
            <RoomRow />
            <ModeRow number="05" href="/custom" title="Custom Game" detail="Your categories, difficulty, rounds and clock." />
            <ModeRow number="06" href="/practice" title="Practice" detail="No clock and no pressure. Reveal any answer." />
          </div>
        </section>
      </div>

      <section className="mt-20 grid border-t border-line md:grid-cols-3 md:divide-x md:divide-line" aria-label="How it works">
        {[
          ['Read the prompt', '“Name a ...” with many right answers, from science to cricket to memes.'],
          ['Type one answer', 'Wrong guesses cost nothing. The first correct one locks in.'],
          ['See the curve', 'Every accepted answer is revealed, along with where yours landed.'],
        ].map(([title, text], i) => (
          <div key={title} className="border-b border-line py-6 md:border-b-0 md:px-6 md:first:pl-0">
            <p className="num text-signal">{i + 1}</p>
            <h3 className="display mt-2 text-2xl">{title}</h3>
            <p className="mt-2 text-sm text-mute">{text}</p>
          </div>
        ))}
      </section>
      <p className="mt-6 text-sm text-mute">
        No account needed.{' '}
        <Link href="/how-to-play" className="underline underline-offset-4 hover:text-bone">
          Rules and scoring
        </Link>
      </p>
    </main>
  );
}
