import type { Server as HttpServer } from 'node:http';
import {
  clientEventSchemas,
  type ClientEventName,
  type ClientEventPayload,
  type SubmitResult,
  type UserProfile,
} from '@longtail/shared';
import { Server, type Socket } from 'socket.io';
import type { Tokens } from './auth/tokens';
import type { Db } from './db/client';
import type { RoomManager } from './game/manager';
import { TokenBucket } from './game/rateLimit';
import { getUser } from './repositories/users';

/** An expected refusal whose message is safe to show the player. */
class Refused extends Error {}

export interface RealtimeDeps {
  db: Db;
  tokens: Tokens;
  manager: RoomManager;
  allowOrigin: (origin: string | undefined) => boolean;
}

export function attachRealtime(http: HttpServer, deps: RealtimeDeps): Server {
  const { db, tokens, manager } = deps;
  const io = new Server(http, {
    cors: { origin: (origin, done) => done(null, deps.allowOrigin(origin)) },
    // The handshake is checked too, not only the CORS preflight.
    allowRequest: (req, done) => done(null, deps.allowOrigin(req.headers.origin)),
    maxHttpBufferSize: 16_000,
    pingInterval: 10_000,
    pingTimeout: 8000,
  });

  io.use((socket, next) => {
    void (async () => {
      const id = await tokens.verify(socket.handshake.auth?.token);
      const user = id ? await getUser(db, id) : null;
      if (!user) return next(new Error('unauthorized'));
      socket.data.user = user;
      next();
    })().catch(() => next(new Error('unavailable')));
  });

  // Limits shared by all of one player's tabs.
  const buckets = new Map<string, { join: TokenBucket; create: TokenBucket }>();
  const limitsFor = (userId: string) => {
    let entry = buckets.get(userId);
    if (!entry) {
      entry = { join: new TokenBucket(10, 0.2), create: new TokenBucket(8, 0.1) };
      if (buckets.size > 20_000) buckets.clear();
      buckets.set(userId, entry);
    }
    return entry;
  };

  io.on('connection', (socket: Socket) => {
    const userId = (socket.data.user as UserProfile).id;
    const messages = new TokenBucket(30, 12);

    function on<E extends ClientEventName>(
      event: E,
      handler: (payload: ClientEventPayload<E>) => object | void | Promise<object | void>,
    ): void {
      socket.on(event as string, (raw: unknown, ack: unknown) => {
        const reply = typeof ack === 'function' ? (ack as (res: object) => void) : () => {};
        if (!messages.take(Date.now())) return reply({ ok: false, error: 'Slow down a moment.', code: 'rate' });
        const parsed = clientEventSchemas[event].safeParse(raw ?? {});
        if (!parsed.success) {
          return reply({ ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid request.', code: 'invalid' });
        }
        void (async () => {
          try {
            const out = await handler(parsed.data as ClientEventPayload<E>);
            reply({ ok: true, ...(out ?? {}) });
          } catch (err) {
            if (err instanceof Refused) return reply({ ok: false, error: err.message });
            console.error(`[socket] ${event} failed:`, err);
            reply({ ok: false, error: 'Something went wrong on our side.' });
          }
        })();
      });
    }

    const profile = async () => {
      const user = await getUser(db, userId);
      if (!user) throw new Refused('Your session has expired. Reload the page.');
      return user;
    };
    const check = (result: string | null) => {
      if (result) throw new Refused(result);
    };
    const member = (code: string) => {
      const found = manager.member(userId, code);
      if (!found) throw new Refused('You are not in that room any more.');
      return found;
    };
    const engine = (code: string) => {
      const { room, player } = member(code);
      if (!room.game) throw new Refused('No game is running.');
      return { game: room.game, player };
    };
    const opened = (room: ReturnType<RoomManager['createPrivate']>) => {
      if (typeof room === 'string') throw new Refused(room);
      return { code: room.code };
    };

    on('room:create', async ({ settings }) => {
      if (!limitsFor(userId).create.take(Date.now())) throw new Refused('Too many rooms. Wait a minute.');
      return opened(manager.createPrivate(await profile(), socket.id, settings));
    });
    on('room:join', async ({ code }) => {
      // Also stops anyone walking through every possible code.
      if (!limitsFor(userId).join.take(Date.now())) throw new Refused('Too many attempts. Wait a moment.');
      return opened(manager.join(await profile(), socket.id, code));
    });
    on('room:resume', ({ code }) => {
      if (!code) return manager.current(userId);
      if (!manager.reattach(userId, socket.id, code)) throw new Refused('That session has ended.');
      return { code };
    });
    on('match:quick', async ({ format }) => {
      if (!limitsFor(userId).join.take(Date.now())) throw new Refused('Too many attempts. Wait a moment.');
      return opened(manager.quickMatch(await profile(), socket.id, format));
    });
    on('solo:start', async ({ mode, settings }) => {
      if (!limitsFor(userId).create.take(Date.now())) throw new Refused('Too many games at once. Wait a minute.');
      return opened(await manager.startSolo(await profile(), socket.id, mode, settings));
    });
    on('room:leave', ({ code }) => manager.leave(userId, code));
    on('room:away', ({ code }) => manager.away(socket.id, code));
    on('room:settings', ({ code, settings }) => check(member(code).room.updateSettings(userId, settings)));
    on('room:kick', ({ code, playerId }) => check(manager.kick(userId, code, playerId)));
    on('room:start', async ({ code }) => check(await member(code).room.start(userId)));
    on('room:rematch', ({ code }) => check(member(code).room.rematch(userId)));
    on('room:react', ({ code, kind }) => member(code).room.react(userId, kind));
    on('game:submit', ({ code, round, text }): SubmitResult => {
      const { game, player } = engine(code);
      return game.submit(player, round, text);
    });
    on('game:next', ({ code, round }) => {
      const { game, player } = engine(code);
      game.next(player, round);
    });
    on('game:reveal', ({ code, round }) => {
      const { game, player } = engine(code);
      game.giveUp(player, round);
    });
    on('game:end', ({ code }) => {
      const { room } = member(code);
      if (!room.isSolo) throw new Refused('Leave the room instead.');
      room.game?.quit();
    });

    socket.on('disconnect', () => manager.disconnect(socket.id));
  });

  return io;
}
