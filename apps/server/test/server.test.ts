/**
 * End to end through real sockets and HTTP. Runs on an in-memory Postgres; set
 * TEST_DATABASE_URL (a server where databases may be created) to use a real one.
 */
import { tmpdir } from 'node:os';
import type { AddressInfo } from 'node:net';
import type { Question, RoomSnapshot } from '@longtail/shared';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { googleVerifier } from '../src/auth/google';
import { loadConfig } from '../src/config';
import { openDb, openPglite, type Db } from '../src/db/client';
import { buildServer } from '../src/server';
import { temporaryDatabase } from './temporaryDatabase';

const ADMIN = 'admin-test-token';
const CLIENT_ID = 'test-client.apps.googleusercontent.com';

let server: Awaited<ReturnType<typeof buildServer>>;
let base: string;
let dropDatabase = async () => {};
let signGoogle: (claims: object, audience?: string) => Promise<string>;
const sockets: Socket[] = [];

beforeAll(async () => {
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256' }] });
  signGoogle = (claims, audience = CLIENT_ID) =>
    new SignJWT({ ...claims })
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuer('https://accounts.google.com')
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey);

  const config = loadConfig({
    SESSION_SECRET: 'integration-test-secret',
    ADMIN_TOKEN: ADMIN,
    CLIENT_ORIGIN: 'http://allowed.test',
    DATA_DIR: tmpdir(),
  });
  let db: Db;
  const url = process.env.TEST_DATABASE_URL;
  if (url) {
    const temporary = await temporaryDatabase(url);
    dropDatabase = temporary.drop;
    db = await openDb({ ...config, databaseUrl: temporary.url });
  } else {
    db = await openPglite(null);
  }
  server = await buildServer(config, {
    db,
    google: googleVerifier(CLIENT_ID, keys),
    generator: null,
    quiet: true,
  });
  await new Promise<void>((resolve) => server.http.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.http.address() as AddressInfo).port}`;
});

afterAll(async () => {
  for (const socket of sockets) socket.disconnect();
  await server.close();
  await dropDatabase();
});

async function http(path: string, options: { token?: string; method?: string; body?: unknown } = {}) {
  const res = await fetch(`${base}/api${path}`, {
    method: options.method ?? (options.body ? 'POST' : 'GET'),
    headers: {
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  const json = res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text;
  return { status: res.status, body: json as any, headers: res.headers };
}

async function player(name: string, existingToken?: string) {
  const token: string = existingToken ?? (await http('/auth/guest', { body: { name } })).body.token;
  const socket = io(base, { auth: { token }, transports: ['websocket'] });
  sockets.push(socket);
  let latest: RoomSnapshot | null = null;
  const waiters = new Set<() => void>();
  socket.on('room:state', (state: RoomSnapshot) => {
    latest = state;
    for (const wake of waiters) wake();
  });
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });

  return {
    token,
    socket,
    get state() {
      return latest!;
    },
    send: (event: string, payload: unknown): Promise<any> => socket.timeout(5000).emitWithAck(event, payload),
    /** Resolves with the first state that satisfies the test, including the current one. */
    until(test: (s: RoomSnapshot) => boolean, ms = 12_000): Promise<RoomSnapshot> {
      return new Promise((resolve, reject) => {
        const check = () => {
          if (!latest || !test(latest)) return;
          clearTimeout(timer);
          waiters.delete(check);
          resolve(latest);
        };
        const timer = setTimeout(() => {
          waiters.delete(check);
          reject(new Error(`timed out waiting; last state ${latest?.phase} round ${latest?.round}`));
        }, ms);
        waiters.add(check);
        check();
      });
    },
  };
}

/** The test knows the answers because it shares the server's bank. */
const answer = (state: RoomSnapshot, tierRank = 0) => {
  const q = server.bank.get(state.prompt!.id) as Question;
  const sorted = [...q.answers].sort((a, b) => b.tier - a.tier);
  return sorted[tierRank]!;
};

describe('access and validation', () => {
  it('refuses sockets without a valid token', async () => {
    await expect(player('x', 'not-a-token')).rejects.toThrow('unauthorized');
  });

  it('refuses browser origins that are not allowed', async () => {
    const allowed = await fetch(`${base}/api/health`, { headers: { origin: 'http://allowed.test' } });
    expect(allowed.headers.get('access-control-allow-origin')).toBe('http://allowed.test');
    const other = await fetch(`${base}/api/health`, { headers: { origin: 'http://evil.test' } });
    expect(other.headers.get('access-control-allow-origin')).toBeNull();
    const handshake = await fetch(`${base}/socket.io/?EIO=4&transport=polling`, { headers: { origin: 'http://evil.test' } });
    expect(handshake.status).toBe(403);
  });

  it('validates every socket payload', async () => {
    const ana = await player('Ana');
    for (const [event, payload] of [
      ['room:join', { code: 'nope!' }],
      ['room:create', { settings: { rounds: 999 } }],
      ['room:create', { settings: { score: 1000 } }],
      ['game:submit', { code: 'BBBB', round: 1, text: 'x'.repeat(500) }],
      ['game:submit', { code: 'BBBB', round: 1.5, text: 'ok' }],
      ['solo:start', { mode: 'god-mode' }],
    ] as const) {
      const reply = await ana.send(event, payload);
      expect(reply, `${event} ${JSON.stringify(payload).slice(0, 60)}`).toMatchObject({ ok: false, code: 'invalid' });
    }
    expect(await ana.send('room:start', { code: 'BBBB' })).toMatchObject({ ok: false });
  });

  it('rejects bad profile data', async () => {
    expect((await http('/auth/guest', { body: { name: 'a' } })).status).toBe(400);
    expect((await http('/auth/guest', { body: { name: 'Ana', score: 1 } })).status).toBe(400);
    expect((await http('/me')).status).toBe(401);
  });
});

describe('a multiplayer game', () => {
  it('stays consistent across players and is recorded for both', async () => {
    const ana = await player('Ana');
    const ben = await player('Ben');
    const { code } = await ana.send('room:create', { settings: { rounds: 3, timeLimit: 10 } });
    expect(await ben.send('room:join', { code: code.toLowerCase() })).toMatchObject({ ok: true, code });
    await ana.until((s) => s.players.length === 2);
    expect(await ben.send('room:start', { code })).toMatchObject({ ok: false });
    expect(await ana.send('room:start', { code })).toMatchObject({ ok: true });

    let benScore = 0;
    for (let round = 1; round <= 3; round++) {
      const a = await ana.until((s) => s.phase === 'question' && s.round === round);
      const b = await ben.until((s) => s.phase === 'question' && s.round === round);
      expect(b.prompt).toEqual(a.prompt);
      expect(b.endsAt).toBe(a.endsAt);

      const rare = answer(a, 0);
      const first = await ana.send('game:submit', { code, round, text: rare.answer });
      expect(first).toMatchObject({ ok: true, accepted: true, tier: rare.tier });
      expect(await ana.send('game:submit', { code, round, text: rare.answer })).toMatchObject({ accepted: false, reason: 'locked' });
      expect(await ben.send('game:submit', { code, round, text: 'zzzz not real' })).toMatchObject({ accepted: false, reason: 'unknown' });

      // Ben drops mid-round in round 2 and comes back.
      if (round === 2) {
        ben.socket.disconnect();
        const reveal = await ana.until((s) => s.phase === 'reveal' && s.round === 2);
        expect(reveal.players[1]).toMatchObject({ connected: false, score: benScore });
        const again = await player('Ben', ben.token);
        expect(await again.send('room:join', { code })).toMatchObject({ ok: true });
        const resumed = await again.until((s) => s.phase === 'reveal' && s.round === 2);
        expect(resumed.players[1]).toMatchObject({ connected: true, score: benScore });
        Object.assign(ben, { socket: again.socket, send: again.send, until: again.until.bind(again) });
      } else {
        await ben.send('game:submit', { code, round, text: rare.answer });
        const reveal = await ana.until((s) => s.phase === 'reveal' && s.round === round);
        const mine = reveal.reveal!.results.find((r) => r.playerId === reveal.players[1]!.id)!;
        // Same answer as Ana, so Clash halves it.
        expect(mine.clashPenalty).toBeGreaterThan(0);
        benScore = reveal.players[1]!.score;
      }
      await ana.send('game:next', { code, round });
    }

    const final = await ana.until((s) => s.final?.matchId != null);
    const other = await ben.until((s) => s.final?.matchId != null);
    expect(other.final!.standings).toEqual(final.final!.standings);
    expect(final.final!.standings[0]).toMatchObject({ name: 'Ana', rank: 1, answered: 3 });
    expect(final.final!.unlocked).toEqual(expect.arrayContaining(['first-game', 'winner']));

    for (const who of [ana, ben]) {
      const history = (await http('/history', { token: who.token })).body;
      expect(history).toHaveLength(1);
      expect(history[0]).toMatchObject({ mode: 'private', players: 2, winnerName: 'Ana' });
      const detail = (await http(`/history/${history[0].id}`, { token: who.token })).body;
      expect(detail.answers).toHaveLength(3);
      expect(detail.standings).toHaveLength(2);
    }
    const stats = (await http('/stats', { token: ana.token })).body;
    expect(stats).toMatchObject({ games: 1, wins: 1, multiplayerGames: 1, answerRate: 1 });
    const board = (await http('/leaderboard?board=total', { token: ben.token })).body;
    expect(board.entries[0].name).toBe('Ana');
    expect(board.you.name).toBe('Ben');
    const achievements = (await http('/achievements', { token: ana.token })).body;
    expect(achievements.find((a: any) => a.id === 'winner').earnedAt).toBeTruthy();

    // Play again in the same room.
    expect(await ana.send('room:rematch', { code })).toMatchObject({ ok: true });
    const lobby = await ana.until((s) => s.phase === 'lobby');
    expect(lobby.players.map((p) => [p.name, p.score, p.wins])).toEqual([['Ana', 0, 1], ['Ben', 0, 0]]);

    // Someone who was not in a match cannot read it.
    const eve = await player('Eve');
    const id = (await http('/history', { token: ana.token })).body[0].id;
    expect((await http(`/history/${id}`, { token: eve.token })).status).toBe(404);
  }, 60_000);
});

describe('the daily challenge', () => {
  it('gives everyone the same prompts, once, and survives a reload', async () => {
    const dee = await player('Dee');
    const eli = await player('Eli');
    const { code } = await dee.send('solo:start', { mode: 'daily' });
    await eli.send('solo:start', { mode: 'daily' });
    const first = await dee.until((s) => s.phase === 'question' && s.round === 1);
    const theirs = await eli.until((s) => s.phase === 'question' && s.round === 1);
    expect(theirs.prompt).toEqual(first.prompt);
    expect(first.totalRounds).toBe(7);
    expect(first.settings.timeLimit).toBe(25);

    await dee.send('game:submit', { code, round: 1, text: answer(first).answer });
    const revealed = await dee.until((s) => s.phase === 'reveal');
    const scoreSoFar = revealed.players[0]!.score;
    expect(scoreSoFar).toBeGreaterThan(0);

    // The session is lost (as after a server restart); progress comes back from the database.
    dee.socket.disconnect();
    server.manager.leave(revealed.players[0]!.id, code);
    const back = await player('Dee', dee.token);
    const resumed = await back.send('solo:start', { mode: 'daily' });
    expect(resumed.code).not.toBe(code);
    let state = await back.until((s) => s.code === resumed.code && s.round >= 1);
    expect(state.round).toBe(1);
    expect(state.players[0]!.score).toBe(scoreSoFar);

    for (let round = 2; round <= 7; round++) {
      state = await back.until((s) => s.code === resumed.code && s.phase === 'question' && s.round === round);
      await back.send('game:submit', { code: resumed.code, round, text: answer(state).answer });
      await back.until((s) => s.phase === 'reveal' && s.round === round);
      await back.send('game:next', { code: resumed.code, round });
    }
    const done = await back.until((s) => s.final?.daily != null);
    expect(done.final!.daily).toMatchObject({ rank: 1, players: 1 });
    expect(done.final!.standings[0]!.answered).toBe(7);

    expect(await back.send('solo:start', { mode: 'daily' })).toMatchObject({ ok: false, error: expect.stringContaining('already played') });
    const status = (await http('/daily', { token: back.token })).body;
    expect(status).toMatchObject({ state: 'done', roundsPlayed: 7, streak: 1, score: done.final!.standings[0]!.score });
    expect(status.marks).toHaveLength(7);
    const board = (await http('/leaderboard?board=daily')).body;
    expect(board.entries.map((e: any) => e.name)).toEqual(['Dee']);
  }, 90_000);
});

describe('public rooms', () => {
  it('lists open rooms', async () => {
    const fay = await player('Fay');
    const { code } = await fay.send('match:quick', {});
    const rooms = (await http('/rooms/public')).body;
    expect(rooms).toContainEqual(expect.objectContaining({ code, players: 1, format: 'rounds' }));
    await fay.send('room:leave', { code });
  });
});

describe('accounts', () => {
  it('upgrades a guest to a Google account and finds it again', async () => {
    const guest = (await http('/auth/guest', { body: { name: 'Gus' } })).body;
    const credential = await signGoogle({ sub: 'google-123', name: 'Gus Grant' });
    const linked = await http('/auth/google', { token: guest.token, body: { credential } });
    expect(linked.body.user).toMatchObject({ id: guest.user.id, name: 'Gus', isGuest: false });
    const elsewhere = await http('/auth/google', { body: { credential } });
    expect(elsewhere.body.user.id).toBe(guest.user.id);
  });

  it('rejects tokens meant for another app', async () => {
    const credential = await signGoogle({ sub: 'google-9' }, 'someone-else');
    expect((await http('/auth/google', { body: { credential } })).status).toBe(401);
  });

  it('updates a profile', async () => {
    const guest = (await http('/auth/guest', { body: {} })).body;
    const res = await http('/me', {
      method: 'PATCH',
      token: guest.token,
      body: { name: '  New   Name ', avatar: { shape: 'bolt', color: '#3ddc97' } },
    });
    expect(res.body).toMatchObject({ name: 'New Name', avatar: { shape: 'bolt' } });
  });
});

describe('reports and admin', () => {
  const question = {
    category: 'geography',
    difficulty: 'easy',
    prompt: 'Name a test-only river bank',
    explanation: 'Only exists while the tests run.',
    answers: [
      { answer: 'North Bank', aliases: ['North'], tier: 1 },
      { answer: 'South Bank', aliases: [], tier: 4 },
    ],
  };

  it('requires the admin token', async () => {
    expect((await http('/admin/overview')).status).toBe(401);
    expect((await http('/admin/overview', { token: 'wrong' })).status).toBe(401);
    expect((await http('/admin/overview', { token: ADMIN })).body).toMatchObject({ generator: false });
  });

  it('creates, edits and deletes questions, updating the live bank', async () => {
    const before = server.bank.size;
    const made = await http('/admin/questions', { token: ADMIN, body: question });
    expect(made.status).toBe(201);
    expect(server.bank.size).toBe(before + 1);
    expect((await http('/admin/questions', { token: ADMIN, body: question })).status).toBe(409);
    const bad = { ...question, answers: [...question.answers, { answer: 'north', tier: 2 }] };
    expect((await http('/admin/questions', { token: ADMIN, body: bad })).status).toBe(400);

    const edited = await http(`/admin/questions/${made.body.id}`, {
      method: 'PUT',
      token: ADMIN,
      body: { ...question, difficulty: 'hard' },
    });
    expect(edited.body).toMatchObject({ difficulty: 'hard', source: 'admin' });
    const found = await http('/admin/questions?search=test-only&status=published', { token: ADMIN });
    expect(found.body.total).toBe(1);

    await http(`/admin/questions/${made.body.id}/status`, { method: 'PATCH', token: ADMIN, body: { status: 'retired' } });
    expect(server.bank.size).toBe(before);
    expect((await http(`/admin/questions/${made.body.id}`, { method: 'DELETE', token: ADMIN })).status).toBe(204);
    expect((await http(`/admin/questions/${made.body.id}`, { token: ADMIN })).status).toBe(404);
  });

  it('imports with a dry run first, then exports', async () => {
    const content =
      'category,difficulty,prompt,explanation,answer,aliases,tier\n' +
      'science,easy,Name an imported test gas,Imported by the tests.,Oxygen,O2,1\n' +
      'science,easy,Name an imported test gas,Imported by the tests.,Argon,Ar,3\n';
    const before = server.bank.size;
    const dry = await http('/admin/import', { token: ADMIN, body: { format: 'csv', content, dryRun: true } });
    expect(dry.body).toMatchObject({ created: 1, errors: [], dryRun: true });
    expect(server.bank.size).toBe(before);
    const real = await http('/admin/import', { token: ADMIN, body: { format: 'csv', content } });
    expect(real.body.created).toBe(1);
    expect(server.bank.size).toBe(before + 1);
    const again = await http('/admin/import', { token: ADMIN, body: { format: 'csv', content } });
    expect(again.body).toMatchObject({ created: 0, skipped: 1 });

    const csv = await http('/admin/export?format=csv', { token: ADMIN });
    expect(csv.headers.get('content-type')).toContain('text/csv');
    expect(csv.body).toContain('Name an imported test gas');
    const json = await http('/admin/export', { token: ADMIN });
    expect(json.body.questions.length).toBe(before + 1);
  });

  it('collects reports and lets an admin close them', async () => {
    const user = (await http('/auth/guest', { body: {} })).body;
    const id = server.bank.all()[0]!.id;
    const input = { questionId: id, reason: 'missing-answer', answerText: 'Something else' };
    expect((await http('/reports', { token: user.token, body: input })).status).toBe(201);
    expect((await http('/reports', { token: user.token, body: input })).body.result).toBe('duplicate');
    expect((await http('/reports', { token: user.token, body: { ...input, questionId: 'nope' } })).status).toBe(404);

    const open = (await http('/admin/reports', { token: ADMIN })).body;
    expect(open).toHaveLength(1);
    await http(`/admin/reports/${open[0].id}`, { method: 'PATCH', token: ADMIN, body: { status: 'resolved' } });
    expect((await http('/admin/reports', { token: ADMIN })).body).toHaveLength(0);
  });

  it('explains when generation is off', async () => {
    const res = await http('/admin/generate', { token: ADMIN, body: { category: 'science', difficulty: 'easy', count: 2 } });
    expect(res.status).toBe(503);
    expect(res.body.error).toContain('ANTHROPIC_API_KEY');
  });
});
