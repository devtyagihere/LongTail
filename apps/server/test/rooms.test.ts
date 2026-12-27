import { ROOM_CODE_ALPHABET } from '@longtail/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RoomManager } from '../src/game/manager';
import { Room, ROOM_TIMING } from '../src/game/room';
import { fakeDeps, profile } from './fixtures';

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
});

const room = (result: Room | string): Room => {
  if (typeof result === 'string') throw new Error(result);
  return result;
};

describe('private rooms', () => {
  it('creates unique four-letter codes without vowels', () => {
    const codes = new Set<string>();
    for (let i = 0; i < 300; i++) codes.add(room(manager.createPrivate(profile(`u${i}`), `s${i}`)).code);
    expect(codes.size).toBe(300);
    const pattern = new RegExp(`^[${ROOM_CODE_ALPHABET}]{4}$`);
    for (const code of codes) expect(code).toMatch(pattern);
  });

  it('lets friends join by code and shows everyone the same roster', () => {
    const r = room(manager.createPrivate(profile('ana'), 's1'));
    room(manager.join(profile('ben'), 's2', r.code));
    room(manager.join(profile('cat'), 's3', r.code));
    for (const socket of ['s1', 's2', 's3']) {
      expect(env.state(socket).players.map((p: any) => p.name)).toEqual(['Ana', 'Ben', 'Cat']);
      expect(env.state(socket).hostId).toBe('ana');
    }
  });

  it('refuses unknown codes and full rooms', () => {
    const r = room(manager.createPrivate(profile('ana'), 's1', { maxPlayers: 2 }));
    room(manager.join(profile('ben'), 's2', r.code));
    expect(manager.join(profile('cat'), 's3', r.code)).toBe('This room is full.');
    expect(manager.join(profile('cat'), 's3', 'ZZZZ')).toMatch(/No room/);
  });

  it('only lets the host change settings, start and kick', async () => {
    const r = room(manager.createPrivate(profile('ana'), 's1'));
    room(manager.join(profile('ben'), 's2', r.code));
    expect(r.updateSettings('ben', { rounds: 3 })).toMatch(/host/);
    expect(await r.start('ben')).toMatch(/host/);
    expect(manager.kick('ben', r.code, 'ana')).toMatch(/host/);
    expect(r.updateSettings('ana', { rounds: 3, timeLimit: 15 })).toBeNull();
    expect(env.state('s2').settings).toMatchObject({ rounds: 3, timeLimit: 15 });

    expect(manager.kick('ana', r.code, 'ben')).toBeNull();
    expect(env.sent.some((m) => m.socket === 's2' && m.event === 'room:gone' && m.payload.reason === 'kicked')).toBe(true);
    expect(manager.join(profile('ben'), 's2b', r.code)).toMatch(/removed/);
  });

  it('keeps the seat and score of someone who disconnects, and restores it', () => {
    const r = room(manager.createPrivate(profile('ana'), 's1'));
    room(manager.join(profile('ben'), 's2', r.code));
    r.players.get('ben')!.score = 75;
    manager.disconnect('s2');
    expect(env.state('s1').players[1]).toMatchObject({ name: 'Ben', connected: false, score: 75 });

    expect(manager.reattach('ben', 's2-new', r.code)).toBe(true);
    expect(env.state('s2-new').players[1]).toMatchObject({ connected: true, score: 75 });
    expect(env.state('s1').players).toHaveLength(2);
  });

  it('hands the room to someone else if the host stays away', () => {
    const r = room(manager.createPrivate(profile('ana'), 's1'));
    room(manager.join(profile('ben'), 's2', r.code));
    manager.disconnect('s1');
    vi.advanceTimersByTime(ROOM_TIMING.hostGrace - 1000);
    expect(r.hostId).toBe('ana');
    vi.advanceTimersByTime(1500);
    expect(r.hostId).toBe('ben');
  });

  it('keeps the host who reloads quickly', () => {
    const r = room(manager.createPrivate(profile('ana'), 's1'));
    room(manager.join(profile('ben'), 's2', r.code));
    manager.disconnect('s1');
    vi.advanceTimersByTime(3000);
    manager.reattach('ana', 's1b', r.code);
    vi.advanceTimersByTime(30_000);
    expect(r.hostId).toBe('ana');
  });

  it('passes the host on at once when they leave, and closes an empty room', () => {
    const r = room(manager.createPrivate(profile('ana'), 's1'));
    room(manager.join(profile('ben'), 's2', r.code));
    manager.leave('ana', r.code);
    expect(r.hostId).toBe('ben');
    manager.leave('ben', r.code);
    expect(manager.get(r.code)).toBeUndefined();
  });

  it('frees abandoned lobby seats but not a lone host who steps away to share the code', () => {
    const r = room(manager.createPrivate(profile('ana'), 's1'));
    manager.disconnect('s1');
    vi.advanceTimersByTime(4 * 60_000);
    expect(manager.get(r.code)?.players.has('ana')).toBe(true);
    manager.reattach('ana', 's1b', r.code);

    room(manager.join(profile('ben'), 's2', r.code));
    manager.disconnect('s2');
    vi.advanceTimersByTime(ROOM_TIMING.lobbySeat + 6000);
    expect([...r.players.keys()]).toEqual(['ana']);

    manager.disconnect('s1b');
    vi.advanceTimersByTime(11 * 60_000);
    expect(manager.get(r.code)).toBeUndefined();
  });

  it('moves a player who joins another room out of the first', () => {
    const a = room(manager.createPrivate(profile('ana'), 's1'));
    room(manager.join(profile('ben'), 's2', a.code));
    const b = room(manager.createPrivate(profile('cat'), 's3'));
    room(manager.join(profile('ben'), 's2', b.code));
    expect(a.players.has('ben')).toBe(false);
    expect(b.players.has('ben')).toBe(true);
    expect(manager.current('ben').code).toBe(b.code);
  });
});

describe('public matchmaking', () => {
  it('fills an open lobby before making a new one', () => {
    const first = room(manager.quickMatch(profile('ana'), 's1', 'rounds'));
    const second = room(manager.quickMatch(profile('ben'), 's2', 'rounds'));
    expect(second.code).toBe(first.code);
    const fuse = room(manager.quickMatch(profile('cat'), 's3', 'fuse'));
    expect(fuse.code).not.toBe(first.code);
    expect(manager.listPublic().map((r) => r.players).sort()).toEqual([1, 2]);
  });

  it('starts by itself once two players are waiting', async () => {
    const r = room(manager.quickMatch(profile('ana'), 's1', 'rounds'));
    expect(env.state('s1').startsAt).toBeNull();
    room(manager.quickMatch(profile('ben'), 's2', 'rounds'));
    expect(env.state('s1').startsAt).toBeGreaterThan(Date.now());
    await vi.advanceTimersByTimeAsync(ROOM_TIMING.publicStart + 100);
    expect(r.inProgress).toBe(true);
  });

  it('cancels the countdown if the room drops to one player', async () => {
    const r = room(manager.quickMatch(profile('ana'), 's1', 'rounds'));
    room(manager.quickMatch(profile('ben'), 's2', 'rounds'));
    manager.disconnect('s2');
    expect(env.state('s1').startsAt).toBeNull();
    await vi.advanceTimersByTimeAsync(ROOM_TIMING.publicStart + 100);
    expect(r.inProgress).toBe(false);
  });

  it('does not let players control a public game', async () => {
    const r = room(manager.quickMatch(profile('ana'), 's1', 'rounds'));
    expect(await r.start('ana')).toMatch(/own/);
    expect(r.updateSettings('ana', { rounds: 15 })).toMatch(/cannot/);
    expect(manager.kick('ana', r.code, 'ana')).toBeTruthy();
  });
});
