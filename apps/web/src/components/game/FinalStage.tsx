'use client';

import { achievementById, TIERS, type RoomSnapshot, type StandingView, type TierId } from '@longtail/shared';
import { motion } from 'framer-motion';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Avatar } from '@/components/Avatar';
import { TierTag } from '@/components/TierTag';
import { Button, buttonClass } from '@/components/ui/Button';
import { celebrate } from '@/lib/confetti';
import { formatDuration, MODE_NAMES, ordinal, tierColor } from '@/lib/format';
import { useSocket } from '@/lib/socket';
import { sfx } from '@/lib/sound';
import { useUi } from '@/lib/ui';
import { CountUp } from './CountUp';
import { ShareButtons } from './ShareButtons';

/** A verdict for single-player scores. The bands are set for seven prompts and scale with the game's length. */
function grade(score: number, rounds: number): string {
  const perSeven = rounds ? (score / rounds) * 7 : 0;
  if (perSeven >= 450) return 'One of a kind';
  if (perSeven > 350) return 'Rare breed';
  if (perSeven > 250) return 'Deep in the tail';
  if (perSeven > 150) return 'Off the beaten path';
  return 'With the herd';
}

function headline(state: RoomSnapshot): string {
  const final = state.final!;
  const me = state.you.playerId;
  const mine = final.standings.find((s) => s.playerId === me);
  if (final.standings.length > 1) {
    if (final.winnerIds.includes(me)) return final.winnerIds.length > 1 ? 'You share the win' : 'You win';
    const winner = final.standings.find((s) => s.playerId === final.winnerIds[0]);
    return winner ? `${winner.name} wins` : 'No winner this time';
  }
  return grade(mine?.score ?? 0, final.recap.length);
}

function Standings({ state }: { state: RoomSnapshot }) {
  const final = state.final!;
  const fuse = state.settings.format === 'fuse';
  return (
    <ol className="border-t border-line">
      {final.standings.map((s: StandingView, i) => {
        const roomTally = state.players.find((p) => p.id === s.playerId);
        return (
          <motion.li
            key={s.playerId}
            initial={{ opacity: 0, x: -18 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.2 + (final.standings.length - i) * 0.12 }}
            className={`flex items-center gap-3 border-b border-line py-3 ${s.playerId === state.you.playerId ? 'bg-raise' : ''}`}
          >
            <span className={`display w-12 text-center text-4xl ${s.rank === 1 ? 'text-signal' : 'text-mute'}`}>{s.rank}</span>
            <Avatar avatar={s.avatar} size={36} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{s.name}</p>
              <p className="truncate text-sm text-mute">
                {fuse ? `${s.answered} passes · ${s.lives ?? 0} lives left` : s.bestAnswer ? `Best: ${s.bestAnswer}` : 'No answers'}
                {s.clashes > 0 && ` · ${s.clashes} clash${s.clashes > 1 ? 'es' : ''}`}
              </p>
            </div>
            {roomTally && roomTally.wins > 0 && (
              <span className="label !text-cult" title="Games won in this room">
                {roomTally.wins}W
              </span>
            )}
            <span className="num min-w-16 text-right text-2xl">
              <CountUp value={s.score} from={0} duration={1200} />
            </span>
          </motion.li>
        );
      })}
    </ol>
  );
}

function RoomTally({ state }: { state: RoomSnapshot }) {
  const players = [...state.players].sort((a, b) => b.wins - a.wins || b.roomPoints - a.roomPoints);
  if (players.length < 2 || !players.some((p) => p.roomPoints > 0 && p.roomPoints !== p.score)) return null;
  return (
    <section className="mt-10">
      <h2 className="label mb-2">This room so far</h2>
      <table className="w-full border-t border-line text-sm">
        <thead className="sr-only">
          <tr>
            <th>Player</th>
            <th>Wins</th>
            <th>Points</th>
          </tr>
        </thead>
        <tbody>
          {players.map((p) => (
            <tr key={p.id} className="border-b border-line">
              <td className="py-2">{p.name}</td>
              <td className="num w-20 py-2 text-right">{p.wins} wins</td>
              <td className="num w-24 py-2 text-right">{p.roomPoints} pts</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function FinalStage({ state, onPlayAgain, onLeave }: { state: RoomSnapshot; onPlayAgain?: () => void; onLeave: () => void }) {
  const { emit } = useSocket();
  const { toast } = useUi();
  const final = state.final!;
  const me = state.you.playerId;
  const mine = final.standings.find((s) => s.playerId === me);
  const multi = final.standings.length > 1;
  const multiplayerRoom = state.mode === 'private' || state.mode === 'public';
  const practice = state.mode === 'practice';
  const host = state.hostId === me;
  const won = final.winnerIds.includes(me);
  const celebrated = useRef(false);
  const [now] = useState(() => Date.now());
  const unlocked = final.unlocked.map(achievementById).filter((a) => a !== undefined);

  useEffect(() => {
    if (celebrated.current || practice) return;
    celebrated.current = true;
    const solidSolo = !multi && (mine?.score ?? 0) >= final.recap.length * 50 && final.recap.length > 0;
    if (won || final.personalBest || solidSolo) {
      celebrate();
      sfx.win();
    } else sfx.finish();
  }, [won, multi, mine, final, practice]);

  const marks = final.recap.map((r) => (r.tier ?? 0) as TierId | 0);
  const title = final.daily
    ? `Daily #${final.daily.number}`
    : `${MODE_NAMES[state.mode]}${multi && mine ? ` · ${ordinal(mine.rank)} of ${final.standings.length}` : ''}`;
  const url = typeof window === 'undefined' ? '' : window.location.origin;

  const rematch = async () => {
    const res = await emit('room:rematch', { code: state.code });
    if (!res.ok) toast(res.error, 'error');
  };

  return (
    <div className="py-8 sm:py-12">
      <p className="label">{title}</p>
      <motion.h1 initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="display mt-2 text-5xl sm:text-7xl">
        {practice ? 'Session over' : headline(state)}
      </motion.h1>

      <div className="mt-6 flex flex-wrap items-end gap-x-10 gap-y-4">
        <p className="display text-[7rem] leading-none text-signal sm:text-[10rem]">
          {/* Practice counts what you found, not points. */}
          <CountUp value={practice ? (mine?.answered ?? 0) : (mine?.score ?? 0)} from={0} duration={1400} />
          <span className="label ml-3 align-middle">{practice ? `of ${final.recap.length} found` : multi ? 'your points' : 'points'}</span>
        </p>
        <div className="space-y-2 pb-4">
          {final.personalBest && <p className="label !text-cult">★ New personal best</p>}
          {final.daily && (
            <p className="max-w-xs text-mute">
              <span className="text-bone">
                Rank {final.daily.rank} of {final.daily.players}
              </span>{' '}
              today
              {final.daily.players > 1 && `, ahead of ${Math.round((final.daily.beaten / (final.daily.players - 1)) * 100)}% of other players`}. Next
              challenge in {formatDuration(Date.parse(final.daily.date) + 86_400_000 - now)}.
            </p>
          )}
        </div>
      </div>

      {marks.length > 0 && (
        <div className="mt-4 flex h-20 items-end gap-1" aria-label="Your rarity round by round">
          {marks.map((mark, i) => (
            <motion.div
              key={i}
              initial={{ height: 0 }}
              animate={{ height: mark ? 12 + mark * 11 : 5 }}
              transition={{ delay: 0.5 + i * 0.07, type: 'spring', stiffness: 200, damping: 20 }}
              className="max-w-14 flex-1"
              style={{ background: tierColor(mark || null) }}
              title={mark ? TIERS[mark - 1]!.name : 'Missed'}
            />
          ))}
        </div>
      )}

      <div className="mt-6 flex flex-wrap gap-3">
        {multiplayerRoom ? (
          state.mode === 'public' || host ? (
            <Button size="lg" onClick={rematch}>
              Play again
            </Button>
          ) : (
            <p className="label self-center">Waiting for the host to start another</p>
          )
        ) : (
          onPlayAgain && (
            <Button size="lg" onClick={onPlayAgain}>
              {practice ? 'Practise more' : 'Play again'}
            </Button>
          )
        )}
        {!practice && <ShareButtons data={{ title, score: mine?.score ?? 0, marks, url }} />}
        {state.mode === 'daily' && (
          <Link href="/leaderboard?board=daily" className={buttonClass('secondary', 'md')}>
            Today’s leaderboard
          </Link>
        )}
        <Button variant="ghost" onClick={onLeave}>
          {multiplayerRoom ? 'Leave room' : 'Home'}
        </Button>
      </div>

      {unlocked.length > 0 && (
        <section className="mt-10 border-y border-cult/60 py-4">
          <h2 className="label !text-cult">Unlocked</h2>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {unlocked.map((a, i) => (
              <motion.li key={a!.id} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.8 + i * 0.15 }}>
                <span className="font-semibold">{a!.name}</span> <span className="text-sm text-mute">{a!.description}</span>
              </motion.li>
            ))}
          </ul>
        </section>
      )}

      <div className={`mt-12 grid gap-10 ${multi ? 'lg:grid-cols-2' : ''}`}>
        {multi && (
          <section>
            <h2 className="label mb-2">Final standings</h2>
            <Standings state={state} />
            <RoomTally state={state} />
          </section>
        )}
        {final.recap.length > 0 && (
          <section>
            <h2 className="label mb-2">{state.settings.format === 'fuse' ? 'Your answers' : 'Round by round'}</h2>
            <ol className="border-t border-line">
              {final.recap.map((r, i) => (
                <li key={`${r.round}-${i}`} className="flex items-center gap-3 border-b border-line py-2.5">
                  <span className="num w-6 text-xs text-mute">{r.round}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-mute">{r.prompt}</p>
                    <p className="flex flex-wrap items-center gap-x-3 font-semibold">
                      {r.answer ?? '—'} <TierTag tier={r.tier} />
                    </p>
                  </div>
                  <span className="num text-lg" style={{ color: tierColor(r.tier) }}>
                    +{r.points}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
      {final.matchId && (
        <p className="mt-6 text-sm">
          <Link href={`/history/${final.matchId}`} className="text-mute underline underline-offset-4 hover:text-bone">
            Saved to your history
          </Link>
        </p>
      )}
    </div>
  );
}
