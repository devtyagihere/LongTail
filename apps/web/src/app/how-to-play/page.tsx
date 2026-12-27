import { FUSE_METER, streakBonus, TIERS } from '@longtail/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Curve } from '@/components/Curve';
import { Page } from '@/components/Page';
import { buttonClass } from '@/components/ui/Button';
import { tierColor } from '@/lib/format';

export const metadata: Metadata = { title: 'How to play' };

const MODES = [
  ['Daily Challenge', 'Seven prompts shared by everyone for one UTC day. One attempt, with its own leaderboard.'],
  ['Solo', 'Seven rounds under standard rules. Counts towards your best game.'],
  ['Private room', 'Make a room, share the four-letter code, and set the rules yourself.'],
  ['Quick play', 'Join a public game. It starts by itself once two players are in.'],
  ['Custom', 'Pick categories, difficulty, 3 to 15 rounds and 10 to 60 seconds, alone or in a room.'],
  ['Practice', 'No clock and nothing recorded. Reveal answers whenever you like.'],
];

export default function HowToPlayPage() {
  return (
    <Page title="How to play" narrow>
      <ol className="space-y-6">
        {[
          ['Read the prompt', 'Every prompt asks you to name one thing that fits, such as “Name a country that borders France”.'],
          ['Type an answer', 'You have 25 seconds. A wrong guess costs nothing, so try again. The first accepted answer locks in. Whatever is in the box when time runs out is submitted for you.'],
          ['Score by rarity', 'Each listed answer belongs to a tier. The further along the curve, the more it is worth, and every prompt hides exactly one Longtail.'],
        ].map(([title, text], i) => (
          <li key={title} className="flex gap-4">
            <span className="display w-10 shrink-0 text-5xl text-signal">{i + 1}</span>
            <div>
              <h2 className="display text-2xl">{title}</h2>
              <p className="mt-1 text-mute">{text}</p>
            </div>
          </li>
        ))}
      </ol>

      <section className="mt-12">
        <Curve plot={130} />
        <table className="mt-6 w-full border-t border-line text-left">
          <caption className="sr-only">Tiers and points</caption>
          <tbody>
            {TIERS.map((t) => (
              <tr key={t.id} className="border-b border-line">
                <th scope="row" className="py-2.5 pr-4 font-semibold">
                  <span className="mr-3 inline-block h-3 w-3" style={{ background: tierColor(t.id) }} aria-hidden />
                  {t.name}
                </th>
                <td className="num w-16 py-2.5 text-right text-lg">{t.points}</td>
                <td className="py-2.5 pl-6 text-sm text-mute">{t.blurb}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="mt-12 space-y-4">
        <h2 className="display text-3xl">Extra rules</h2>
        <p>
          <strong>Streaks.</strong> Answer consecutive rounds to earn a bonus: {[2, 3, 4, 5, 6].map((n) => `+${streakBonus(n)}`).join(', ')}, then +
          {streakBonus(9)} a round. A missed round resets it.
        </p>
        <p>
          <strong>Clash.</strong> In rooms, players who give the same answer each get half its points. Picking what your friends
          will not is part of the game.
        </p>
        <p>
          <strong>Ties.</strong> Level scores are split by the best single answer, then by total answering time.
        </p>
        <p>
          <strong>Fuse.</strong> A turn-based format for two or more. Name something that fits and has not been said to pass the
          fuse on. It burns for a hidden 10 to 30 seconds, and whoever receives it gets at least 8. Holding it when it blows
          costs a life. Every answer’s points fill your meter, and each {FUSE_METER} earns a spare life (five lives at most).
          Last player standing wins.
        </p>
      </section>

      <section className="mt-12">
        <h2 className="display mb-3 text-3xl">Ways to play</h2>
        <dl className="border-t border-line">
          {MODES.map(([name, text]) => (
            <div key={name} className="grid gap-1 border-b border-line py-3 sm:grid-cols-[11rem_1fr]">
              <dt className="font-semibold">{name}</dt>
              <dd className="text-mute">{text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mt-10">
        <p className="text-mute">
          Think an answer should have counted? Use <em>Report</em> on the reveal screen and a person will review it.
        </p>
        <Link href="/solo" className={buttonClass('primary', 'lg', 'mt-6')}>
          Play now
        </Link>
      </section>
    </Page>
  );
}
