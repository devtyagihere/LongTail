import type { TierId } from '@longtail/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RoomManager } from '../src/game/manager';
import type { Room } from '../src/game/room';
import { FUSE_TIMING } from '../src/game/fuse';
import { TIMING } from '../src/game/rounds';
import { fakeDeps, profile, WORDS } from './fixtures';

let env: ReturnType<typeof fakeDeps>;
let manager: RoomManager;

beforeEach(() => {
  vi.useFakeTimers();
  env = fakeDeps();
  manager = new RoomManager(env.deps);
});
afterEach(() => {
  manager.shutdown();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function roomOf(names: string[], settings: Parameters<RoomManager['createPrivate']>[2]): Promise<Room> {
  const room = manager.createPrivate(profile(names[0]!), `s-${names[0]}`, settings) as Room;
  for (const name of names.slice(1)) manager.join(profile(name), `s-${name}`, room.code);
  expect(await room.start(names[0]!)).toBeNull();
  return room;
}

const play = (room: Room, name: string, text: string) =>
  room.game!.submit(room.players.get(name)!, room.game!.round, text);
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const view = (name: string) => env.state(`s-${name}`);

describe('rounds', () => {
  it('runs countdown, question, reveal and results for everyone in step', async () => {
    const room = await roomOf(['ana', 'ben'], { rounds: 3, timeLimit: 20, clash: false });
    expect(view('ana').phase).toBe('countdown');
    expect(view('ana').prompt).toBeNull();

    await wait(TIMING.countdown);
    for (let round = 1; round <= 3; round++) {
      expect(view('ana')).toMatchObject({ phase: 'question', round, totalRounds: 3 });
      expect(view('ben').prompt).toEqual(view('ana').prompt);
      expect(view('ben').endsAt).toBe(view('ana').endsAt);
      expect(view('ana').reveal).toBeNull();

      expect(play(room, 'ana', WORDS[6]).accepted).toBe(true);
      expect(play(room, 'ben', WORDS[1]).accepted).toBe(true);
      await wait(TIMING.allLocked);
      expect(view('ben').phase).toBe('reveal');
      expect(view('ben').reveal.answers).toHaveLength(6);
      await wait(TIMING.reveal);
      if (round < 3) await wait(TIMING.between);
    }

    expect(view('ana').phase).toBe('finished');
    // 100 x 3 plus streak bonuses of 0, 5 and 10.
    expect(view('ana').final.standings.map((s: any) => [s.name, s.score, s.rank])).toEqual([
      ['Ana', 315, 1],
      ['Ben', 45, 2],
    ]);
    expect(view('ben').final.standings).toEqual(view('ana').final.standings);
    expect(view('ana').final.winnerIds).toEqual(['ana']);
    expect(env.matches).toHaveLength(1);
    expect(env.matches[0]).toMatchObject({ mode: 'private', winnerIds: ['ana'] });
    expect(env.matches[0]!.answers).toHaveLength(6);
  });

  it('never sends the answers or another player’s guess before the reveal', async () => {
    const room = await roomOf(['ana', 'ben'], { rounds: 3 });
    await wait(TIMING.countdown);
    play(room, 'ana', WORDS[6]);
    const seenByBen = JSON.stringify(env.sent.filter((m) => m.socket === 's-ben'));
    for (const word of Object.values(WORDS)) expect(seenByBen).not.toContain(word);
    expect(view('ben').players[0]).toMatchObject({ locked: true, score: 0 });
    expect(view('ana').you.answer).toMatchObject({ answer: WORDS[6], points: 100 });
  });

  it('accepts one answer per player per round', async () => {
    const room = await roomOf(['ana', 'ben'], { rounds: 3 });
    await wait(TIMING.countdown);
    expect(play(room, 'ana', 'turnip')).toEqual({ accepted: false, reason: 'unknown' });
    expect(view('ana').you.rejected).toEqual(['turnip']);
    expect(view('ben').you.rejected).toEqual([]);
    expect(play(room, 'ana', WORDS[1]).accepted).toBe(true);
    expect(play(room, 'ana', WORDS[6])).toEqual({ accepted: false, reason: 'locked' });
    expect(room.game!.submit(room.players.get('ben')!, 7, WORDS[6])).toEqual({ accepted: false, reason: 'closed' });
  });

  it('slows down rapid guessing', async () => {
    const room = await roomOf(['ana'], { rounds: 3 });
    await wait(TIMING.countdown);
    const reasons = Array.from({ length: 12 }, (_, i) => play(room, 'ana', `guess ${i}`).reason);
    expect(reasons.filter((r) => r === 'unknown').length).toBeLessThanOrEqual(5);
    expect(reasons.at(-1)).toBe('rate');
    await wait(2000);
    expect(play(room, 'ana', WORDS[2]).accepted).toBe(true);
  });

  it('scores a timeout as zero and breaks the streak', async () => {
    const room = await roomOf(['ana'], { rounds: 3, timeLimit: 10 });
    await wait(TIMING.countdown);
    play(room, 'ana', WORDS[3]);
    await wait(TIMING.allLocked + TIMING.reveal + TIMING.between);
    await wait(10_000 + TIMING.grace);
    expect(view('ana').phase).toBe('reveal');
    expect(view('ana').reveal.results[0]).toMatchObject({ answer: null, points: 0 });
    expect(view('ana').players[0]).toMatchObject({ streak: 0, score: 30 });
  });

  it('refuses answers after the clock and its grace period', async () => {
    const room = await roomOf(['ana', 'ben'], { rounds: 3, timeLimit: 10 });
    await wait(TIMING.countdown + 10_000 + TIMING.grace - 50);
    expect(play(room, 'ana', WORDS[1]).accepted).toBe(true);
    await wait(100);
    expect(play(room, 'ben', WORDS[1])).toEqual({ accepted: false, reason: 'closed' });
  });

  it('halves matching answers when Clash is on', async () => {
    const room = await roomOf(['ana', 'ben', 'cat'], { rounds: 3, clash: true });
    await wait(TIMING.countdown);
    play(room, 'ana', WORDS[4]);
    play(room, 'ben', WORDS[4]);
    play(room, 'cat', WORDS[3]);
    await wait(TIMING.allLocked);
    expect(view('cat').reveal.results.map((r: any) => [r.playerId, r.clashPenalty, r.points])).toEqual([
      ['ana', 30, 30],
      ['ben', 30, 30],
      ['cat', 0, 30],
    ]);
  });

  it('does not wait for a disconnected player, who can come back to their score', async () => {
    const room = await roomOf(['ana', 'ben'], { rounds: 3 });
    await wait(TIMING.countdown);
    play(room, 'ana', WORDS[5]);
    manager.disconnect('s-ben');
    await wait(TIMING.allLocked);
    expect(view('ana').phase).toBe('reveal');

    manager.reattach('ben', 's-ben', room.code);
    expect(view('ben')).toMatchObject({ phase: 'reveal', round: 1 });
    expect(view('ben').reveal.results).toHaveLength(2);
  });

  it('lets the host skip the reveal; others only mark themselves ready', async () => {
    const room = await roomOf(['ana', 'ben', 'cat'], { rounds: 3 });
    await wait(TIMING.countdown);
    await wait(25_000 + TIMING.grace);
    room.game!.next(room.players.get('ben')!, 1);
    expect(view('ana').phase).toBe('reveal');
    expect(view('ana').players[1].ready).toBe(true);
    room.game!.next(room.players.get('ana')!, 1);
    expect(view('ana').phase).toBe('countdown');
  });

  it('plays again in the same room with fresh questions and a running tally', async () => {
    const room = await roomOf(['ana', 'ben'], { rounds: 3 });
    const asked: string[] = [];
    for (let game = 0; game < 2; game++) {
      await wait(TIMING.countdown);
      for (let round = 0; round < 3; round++) {
        asked.push(view('ana').prompt.id);
        play(room, 'ana', WORDS[4]);
        play(room, 'ben', WORDS[1]);
        await wait(TIMING.allLocked + TIMING.reveal);
        if (round < 2) await wait(TIMING.between);
      }
      expect(view('ana').phase).toBe('finished');
      if (game === 0) {
        expect(room.rematch('ben')).toMatch(/host/);
        expect(room.rematch('ana')).toBeNull();
        expect(view('ben')).toMatchObject({ phase: 'lobby', code: room.code });
        expect(view('ben').players[0]).toMatchObject({ score: 0, wins: 1 });
        await room.start('ana');
      }
    }
    expect(new Set(asked).size).toBe(6);
    expect(view('ben').players[0].wins).toBe(2);
  });

  it('lets a late arrival join the game in progress', async () => {
    const room = await roomOf(['ana', 'ben'], { rounds: 3 });
    await wait(TIMING.countdown);
    manager.join(profile('cat'), 's-cat', room.code);
    expect(view('cat')).toMatchObject({ phase: 'question', round: 1 });
    expect(play(room, 'cat', WORDS[2]).accepted).toBe(true);
  });
});

describe('single player', () => {
  it('waits for the player between rounds', async () => {
    const room = (await manager.startSolo(profile('ana'), 's-ana', 'solo')) as Room;
    await wait(TIMING.countdown);
    play(room, 'ana', WORDS[6]);
    await wait(TIMING.allLocked);
    await wait(10 * 60_000);
    expect(view('ana')).toMatchObject({ phase: 'reveal', round: 1, endsAt: null, totalRounds: 7 });
    room.game!.next(room.players.get('ana')!, 1);
    await wait(TIMING.between);
    expect(view('ana')).toMatchObject({ phase: 'question', round: 2 });
    expect(view('ana').players).toHaveLength(1);
  });

  it('cannot be joined by anyone else', async () => {
    const room = (await manager.startSolo(profile('ana'), 's-ana', 'solo')) as Room;
    expect(manager.join(profile('ben'), 's-ben', room.code)).toMatch(/No room/);
  });

  it('practice has no clock, records nothing and can reveal or stop', async () => {
    const room = (await manager.startSolo(profile('ana'), 's-ana', 'practice')) as Room;
    expect(view('ana')).toMatchObject({ phase: 'question', endsAt: null, totalRounds: 0 });
    await wait(5 * 60_000);
    expect(view('ana').phase).toBe('question');
    room.game!.giveUp(room.players.get('ana')!, 1);
    expect(view('ana').phase).toBe('reveal');
    room.game!.next(room.players.get('ana')!, 1);
    expect(view('ana')).toMatchObject({ phase: 'question', round: 2 });
    play(room, 'ana', WORDS[5]);
    await wait(1);
    expect(view('ana').phase).toBe('reveal');
    room.game!.quit();
    expect(view('ana').final.recap).toHaveLength(2);
    expect(env.matches).toHaveLength(0);
  });
});

describe('fuse', () => {
  const holder = (room: Room) => view('ana').fuse.turnPlayerId as string;

  it('needs two players', async () => {
    const room = manager.createPrivate(profile('ana'), 's-ana', { format: 'fuse' }) as Room;
    expect(await room.start('ana')).toMatch(/two/);
  });

  it('passes the turn on a fresh answer only', async () => {
    const room = await roomOf(['ana', 'ben'], { format: 'fuse' });
    await wait(FUSE_TIMING.countdown);
    const first = holder(room);
    const second = first === 'ana' ? 'ben' : 'ana';
    expect(play(room, second, WORDS[1])).toEqual({ accepted: false, reason: 'turn' });
    expect(play(room, first, 'turnip')).toEqual({ accepted: false, reason: 'unknown' });
    expect(holder(room)).toBe(first);
    expect(play(room, first, WORDS[1]).accepted).toBe(true);
    expect(holder(room)).toBe(second);
    expect(play(room, second, WORDS[1])).toEqual({ accepted: false, reason: 'used' });
    expect(view('ben').fuse.used).toEqual([{ answer: WORDS[1], tier: 1, playerId: first }]);
  });

  it('never tells clients when the fuse will blow', async () => {
    await roomOf(['ana', 'ben'], { format: 'fuse' });
    await wait(FUSE_TIMING.countdown);
    expect(view('ana').endsAt).toBeNull();
    expect(Object.keys(view('ana').fuse).sort()).toEqual(['events', 'meters', 'order', 'turnPlayerId', 'turnStartedAt', 'used']);
  });

  it('takes lives until one player is left standing', async () => {
    const room = await roomOf(['ana', 'ben'], { format: 'fuse', lives: 1 });
    await wait(FUSE_TIMING.countdown);
    const loser = holder(room);
    await wait(FUSE_TIMING.maxFuse);
    expect(view('ana').phase).toBe('finished');
    const winner = loser === 'ana' ? 'ben' : 'ana';
    expect(view('ana').final.winnerIds).toEqual([winner]);
    expect(view('ana').final.standings.map((s: any) => [s.playerId, s.rank, s.lives])).toEqual([
      [winner, 1, 1],
      [loser, 2, 0],
    ]);
  });

  it('earns a spare life each time answers fill the 600-point meter', async () => {
    const room = await roomOf(['ana', 'ben'], { format: 'fuse', lives: 2 });
    await wait(FUSE_TIMING.countdown);
    const first = holder(room);
    const second = first === 'ana' ? 'ben' : 'ana';
    // One player keeps taking the rarest word left, the other the commonest.
    const turns: [TierId, TierId][] = [[6, 1], [5, 2], [4, 3]];
    let played = 0;
    for (const [high, low] of [...turns, ...turns, ...turns].slice(0, 8)) {
      expect(play(room, first, WORDS[high]).accepted).toBe(true);
      played += 1;
      if (played === 1) expect(view('ana').fuse.meters[first]).toBe(100);
      if (played < 8) {
        expect(room.players.get(first)!.lives).toBe(2);
        expect(play(room, second, WORDS[low]).accepted).toBe(true);
      }
      await wait(400);
    }
    // 100 + 85 + 60, twice over, then 100 + 85 = 675.
    expect(room.players.get(first)!.lives).toBe(3);
    expect(view('ana').fuse.meters[first]).toBe(75);
  });

  it('gives whoever receives the fuse at least eight seconds', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0); // the shortest possible fuse
    const room = await roomOf(['ana', 'ben'], { format: 'fuse', lives: 2 });
    await wait(FUSE_TIMING.countdown);
    const first = holder(room);
    await wait(FUSE_TIMING.minFuse - 1000);
    expect(play(room, first, WORDS[1]).accepted).toBe(true);
    await wait(FUSE_TIMING.minTurn - 100);
    expect(view('ana').phase).toBe('question');
    await wait(200);
    expect(view('ana').phase).toBe('reveal');
    expect(room.players.get(first === 'ana' ? 'ben' : 'ana')!.lives).toBe(1);
  });

  it('starts a new prompt after a pop', async () => {
    const room = await roomOf(['ana', 'ben'], { format: 'fuse', lives: 2 });
    await wait(FUSE_TIMING.countdown);
    play(room, holder(room), WORDS[6]);
    // The fuse length is random, so step forward until it blows.
    for (let t = 0; t <= FUSE_TIMING.maxFuse && view('ana').phase === 'question'; t += 250) await wait(250);
    expect(view('ana').phase).toBe('reveal');
    await wait(FUSE_TIMING.afterPop);
    expect(view('ana')).toMatchObject({ phase: 'question', round: 2 });
    expect(view('ana').fuse.used).toEqual([]);
  });

  it('does not keep the others waiting on a player who dropped', async () => {
    const room = await roomOf(['ana', 'ben'], { format: 'fuse', lives: 2 });
    await wait(FUSE_TIMING.countdown);
    const first = holder(room);
    manager.disconnect(`s-${first}`);
    await wait(FUSE_TIMING.awayTurn + 10);
    expect(room.players.get(first)!.lives).toBe(1);
  });
});
