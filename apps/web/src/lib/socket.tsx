'use client';

import type { Ack, ClientEventInput, ClientEventName, Reaction, RoomGoneReason, RoomSnapshot } from '@longtail/shared';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import { serverUrl } from './config';
import { useSession } from './session';

export interface RoomEntry {
  state: RoomSnapshot | null;
  gone: RoomGoneReason | null;
  /** Server clock minus this device's clock. */
  offset: number;
}

const EMPTY: RoomEntry = { state: null, gone: null, offset: 0 };

/**
 * Keeps the latest state of every room the server has told us about. State can
 * arrive before the screen that wants it has mounted, so it is stored here.
 */
function createRoomStore() {
  const rooms = new Map<string, RoomEntry>();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((fn) => fn());
  return {
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    get: (code: string | null) => (code ? (rooms.get(code) ?? EMPTY) : EMPTY),
    set(state: RoomSnapshot) {
      const previous = rooms.get(state.code);
      rooms.set(state.code, { state, gone: null, offset: state.serverNow - Date.now() });
      // Versions restart if the server does, so only ignore an exact replay of an older one.
      if (previous?.state && state.version < previous.state.version && state.serverNow <= previous.state.serverNow) {
        rooms.set(state.code, previous);
        return;
      }
      notify();
    },
    drop(code: string, reason: RoomGoneReason) {
      rooms.set(code, { ...EMPTY, gone: reason });
      notify();
    },
    forget(code: string) {
      rooms.delete(code);
    },
    clear() {
      rooms.clear();
      notify();
    },
  };
}

type Emit = <E extends ClientEventName, T = object>(event: E, payload: ClientEventInput<E>) => Promise<Ack<T>>;

interface SocketContext {
  socket: Socket | null;
  connected: boolean;
  emit: Emit;
  rooms: ReturnType<typeof createRoomStore>;
}

const Context = createContext<SocketContext | null>(null);

export function SocketProvider({ children }: { children: ReactNode }) {
  const { token, renew } = useSession();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [rooms] = useState(createRoomStore);

  useEffect(() => {
    if (!token) return;
    const s = io(serverUrl(), { auth: { token }, reconnectionDelayMax: 4000 });
    s.on('connect', () => setConnected(true));
    s.on('disconnect', (reason) => {
      setConnected(false);
      if (reason === 'io server disconnect') s.connect();
    });
    s.on('connect_error', (err) => {
      setConnected(false);
      if (err.message === 'unauthorized') void renew();
    });
    s.on('room:state', (state: RoomSnapshot) => rooms.set(state));
    s.on('room:gone', ({ code, reason }: { code: string; reason: RoomGoneReason }) => rooms.drop(code, reason));
    setSocket(s);
    return () => {
      s.removeAllListeners();
      s.disconnect();
      setSocket(null);
      setConnected(false);
      rooms.clear();
    };
  }, [token, renew, rooms]);

  const emit = useCallback<Emit>(
    async (event, payload) => {
      if (!socket) return { ok: false, error: 'Still connecting. Try again in a moment.' };
      try {
        return await socket.timeout(8000).emitWithAck(event, payload);
      } catch {
        return { ok: false, error: 'The server did not respond. Check your connection.' };
      }
    },
    [socket],
  );

  const value = useMemo(() => ({ socket, connected, emit, rooms }), [socket, connected, emit, rooms]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useSocket(): SocketContext {
  const context = useContext(Context);
  if (!context) throw new Error('useSocket outside SocketProvider');
  return context;
}

/** Live state of one room, re-attaching automatically after a dropped connection. */
export function useRoom(code: string | null): RoomEntry {
  const { socket, emit, rooms } = useSocket();
  const entry = useSyncExternalStore(
    rooms.subscribe,
    () => rooms.get(code),
    () => EMPTY,
  );

  useEffect(() => {
    if (!socket || !code) return;
    const reattach = async () => {
      const res = await emit('room:resume', { code });
      if (!res.ok) rooms.drop(code, 'expired');
    };
    socket.io.on('reconnect', reattach);
    return () => void socket.io.off('reconnect', reattach);
  }, [socket, code, emit, rooms]);

  return entry;
}

export function useReactions(code: string | null) {
  const { socket } = useSocket();
  const [items, setItems] = useState<{ id: number; playerId: string; kind: Reaction }[]>([]);

  useEffect(() => {
    if (!socket || !code) return;
    let next = 0;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const add = (event: { code: string; playerId: string; kind: Reaction }) => {
      if (event.code !== code) return;
      const id = ++next;
      setItems((list) => [...list.slice(-11), { id, playerId: event.playerId, kind: event.kind }]);
      const timer = setTimeout(() => {
        timers.delete(timer);
        setItems((list) => list.filter((item) => item.id !== id));
      }, 2200);
      timers.add(timer);
    };
    socket.on('room:reaction', add);
    return () => {
      socket.off('room:reaction', add);
      timers.forEach(clearTimeout);
      setItems([]);
    };
  }, [socket, code]);

  return items;
}

const pendingAway = new Map<string, ReturnType<typeof setTimeout>>();

/**
 * Tells the server when the screen showing a room goes away, so an absent player
 * is not waited for. The short delay ignores remounts.
 */
export function useAwayOnExit(code: string | null) {
  const { emit } = useSocket();
  const emitter = useRef(emit);
  emitter.current = emit;

  useEffect(() => {
    if (!code) return;
    clearTimeout(pendingAway.get(code));
    pendingAway.delete(code);
    return () => {
      pendingAway.set(
        code,
        setTimeout(() => {
          pendingAway.delete(code);
          void emitter.current('room:away', { code });
        }, 400),
      );
    };
  }, [code]);
}
