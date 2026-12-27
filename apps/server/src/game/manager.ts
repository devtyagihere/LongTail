import { randomInt, randomUUID } from 'node:crypto';
import {
  DEFAULT_SETTINGS,
  mergeSettings,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  type GameFormat,
  type GameSettings,
  type PublicRoomInfo,
  type Question,
  type SettingsPatch,
  type SoloMode,
} from '@longtail/shared';
import { pickQuestions } from '../questions/selection';
import { Room, type RoomDeps } from './room';
import { RoundsGame } from './rounds';
import { isConnected, type DailySession, type Profile } from './types';

export interface DailyOpening {
  completed: boolean;
  questions: Question[];
  session: DailySession;
}

export interface ManagerDeps extends RoomDeps {
  openDaily(userId: string): Promise<DailyOpening>;
}

const EMPTY_TTL = {
  private: 10 * 60_000,
  publicLobby: 20_000,
  publicGame: 2 * 60_000,
  solo: 30 * 60_000,
};

const MAX_ROOMS = 5000;

export class RoomManager {
  private rooms = new Map<string, Room>();
  /** userId -> code of the one multiplayer room they sit in. */
  private memberships = new Map<string, string>();
  /** userId -> code of their current single-player session. */
  private solos = new Map<string, string>();
  private sockets = new Map<string, Set<string>>();
  private sweeper: NodeJS.Timeout;

  constructor(private readonly deps: ManagerDeps) {
    this.sweeper = setInterval(() => this.sweep(), 5000);
    this.sweeper.unref();
  }

  get roomCount(): number {
    return this.rooms.size;
  }

  get(code: string): Room | undefined {
    return this.rooms.get(code);
  }

  private newCode(): string {
    for (;;) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
      if (!this.rooms.has(code)) return code;
    }
  }

  private bind(room: Room, userId: string, socketId: string): void {
    let set = this.sockets.get(socketId);
    if (!set) this.sockets.set(socketId, (set = new Set()));
    set.add(room.code);
    room.attach(userId, socketId);
  }

  private open(mode: 'private' | 'public', settings: GameSettings): Room {
    const room = new Room(this.newCode(), mode, settings, this.deps);
    this.rooms.set(room.code, room);
    return room;
  }

  /** A player sits in at most one multiplayer room. */
  private leaveOthers(userId: string, keep?: string): void {
    const current = this.memberships.get(userId);
    if (!current || current === keep) return;
    const room = this.rooms.get(current);
    const player = room?.players.get(userId);
    if (room && player) {
      for (const socket of player.sockets) this.deps.send(socket, 'room:gone', { code: current, reason: 'closed' });
      this.leave(userId, current);
    } else {
      this.memberships.delete(userId);
    }
  }

  createPrivate(profile: Profile, socketId: string, patch?: SettingsPatch): Room | string {
    if (this.rooms.size >= MAX_ROOMS) return 'The server is full right now. Try again shortly.';
    this.leaveOthers(profile.id);
    const room = this.open('private', mergeSettings(DEFAULT_SETTINGS, patch));
    room.seat(profile);
    this.memberships.set(profile.id, room.code);
    this.bind(room, profile.id, socketId);
    return room;
  }

  join(profile: Profile, socketId: string, code: string): Room | string {
    const room = this.rooms.get(code);
    if (!room || room.isSolo || room.destroyed) return 'No room with that code. Check the letters and try again.';
    const seated = room.seat(profile);
    if (typeof seated === 'string') return seated;
    this.leaveOthers(profile.id, code);
    seated.name = profile.name;
    seated.avatar = profile.avatar;
    this.memberships.set(profile.id, code);
    this.bind(room, profile.id, socketId);
    return room;
  }

  private publicRooms(): Room[] {
    return [...this.rooms.values()].filter((r) => r.mode === 'public' && !r.destroyed && r.connectedCount() > 0);
  }

  quickMatch(profile: Profile, socketId: string, format: GameFormat): Room | string {
    const current = this.rooms.get(this.memberships.get(profile.id) ?? '');
    if (current && current.mode === 'public' && current.settings.format === format) {
      this.bind(current, profile.id, socketId);
      return current;
    }
    const open = this.publicRooms()
      .filter(
        (r) => r.settings.format === format && r.players.size < r.settings.maxPlayers && !r.banned.has(profile.id),
      )
      .sort((a, b) => Number(a.inProgress) - Number(b.inProgress) || b.connectedCount() - a.connectedCount());
    // Joining a fuse game midway would only mean watching, so wait in a lobby instead.
    const target = open.find((r) => !r.inProgress || format === 'rounds');
    if (target) return this.join(profile, socketId, target.code);

    if (this.rooms.size >= MAX_ROOMS) return 'The server is full right now. Try again shortly.';
    this.leaveOthers(profile.id);
    const room = this.open('public', { ...DEFAULT_SETTINGS, format });
    room.seat(profile);
    this.memberships.set(profile.id, room.code);
    this.bind(room, profile.id, socketId);
    return room;
  }

  async startSolo(profile: Profile, socketId: string, mode: SoloMode, patch?: SettingsPatch): Promise<Room | string> {
    const previous = this.rooms.get(this.solos.get(profile.id) ?? '');

    if (mode === 'daily') {
      const opening = await this.deps.openDaily(profile.id);
      // Still in today's run (another tab, or a refresh): carry on with it.
      const live = this.rooms.get(this.solos.get(profile.id) ?? '');
      if (live && !live.destroyed && live.mode === 'daily' && live.inProgress && !opening.completed) {
        this.bind(live, profile.id, socketId);
        return live;
      }
      if (opening.completed) return "You have already played today's challenge. A new one arrives at midnight UTC.";
      const settings: GameSettings = { ...DEFAULT_SETTINGS, clash: false, rounds: opening.questions.length };
      const room = this.openSolo(profile, socketId, 'daily', settings);
      room.game = new RoundsGame(room, { questions: opening.questions, daily: opening.session });
      room.game.start();
      return room;
    }

    const base: GameSettings = { ...DEFAULT_SETTINGS, clash: false, maxPlayers: 2 };
    // "Solo" is always standard rules, so its scores are comparable.
    const settings = mode === 'solo' ? base : { ...mergeSettings(base, patch), format: 'rounds' as const, clash: false };
    if (mode === 'practice') settings.streakBonus = false;
    const room = this.openSolo(profile, socketId, mode, settings);
    if (previous && previous !== room) for (const id of previous.usedQuestionIds) room.usedQuestionIds.add(id);
    const exclude = await room.exclusions();
    if (room.destroyed) return 'That session was replaced.';

    if (mode === 'practice') {
      room.game = new RoundsGame(room, { questions: [], nextQuestion: () => room.drawOne(exclude) });
    } else {
      const questions = pickQuestions(this.deps.bank.all(), {
        count: settings.rounds,
        categories: settings.categories,
        difficulty: settings.difficulty,
        exclude,
      });
      if (questions.length === 0) return 'No questions match these settings.';
      room.game = new RoundsGame(room, { questions });
    }
    room.game.start();
    return room;
  }

  private openSolo(profile: Profile, socketId: string, mode: SoloMode, settings: GameSettings): Room {
    const old = this.rooms.get(this.solos.get(profile.id) ?? '');
    if (old) this.destroy(old);
    const room = new Room(`solo-${randomUUID()}`, mode, settings, this.deps);
    this.rooms.set(room.code, room);
    this.solos.set(profile.id, room.code);
    room.seat(profile);
    this.bind(room, profile.id, socketId);
    return room;
  }

  /** What a returning player was doing. */
  current(userId: string): { code: string | null; solo: { code: string; mode: string } | null } {
    const room = this.rooms.get(this.memberships.get(userId) ?? '');
    const solo = this.rooms.get(this.solos.get(userId) ?? '');
    return {
      code: room?.players.has(userId) ? room.code : null,
      solo: solo?.inProgress ? { code: solo.code, mode: solo.mode } : null,
    };
  }

  /** Re-attaches a new socket to a seat the player still holds. */
  reattach(userId: string, socketId: string, code: string): boolean {
    const member = this.member(userId, code);
    if (!member) return false;
    this.bind(member.room, userId, socketId);
    return true;
  }

  kick(userId: string, code: string, targetId: string): string | null {
    const room = this.rooms.get(code);
    if (!room?.players.has(userId)) return 'You are not in that room.';
    const sockets = [...(room.players.get(targetId)?.sockets ?? [])];
    const error = room.kick(userId, targetId);
    if (error) return error;
    if (this.memberships.get(targetId) === code) this.memberships.delete(targetId);
    for (const socket of sockets) this.sockets.get(socket)?.delete(code);
    return null;
  }

  member(userId: string, code: string) {
    const room = this.rooms.get(code);
    const player = room?.players.get(userId);
    return room && player ? { room, player } : null;
  }

  away(socketId: string, code: string): void {
    this.sockets.get(socketId)?.delete(code);
    this.rooms.get(code)?.detach(socketId);
  }

  leave(userId: string, code: string): void {
    const room = this.rooms.get(code);
    if (this.memberships.get(userId) === code) this.memberships.delete(userId);
    if (!room) return;
    const player = room.players.get(userId);
    if (!player) return;
    for (const socket of player.sockets) this.sockets.get(socket)?.delete(code);
    if (room.isSolo) {
      this.destroy(room);
      return;
    }
    room.remove(userId);
    if (room.players.size === 0) this.destroy(room);
  }

  disconnect(socketId: string): void {
    for (const code of this.sockets.get(socketId) ?? []) this.rooms.get(code)?.detach(socketId);
    this.sockets.delete(socketId);
  }

  updateProfile(profile: Profile): void {
    for (const code of [this.memberships.get(profile.id), this.solos.get(profile.id)]) {
      const room = this.rooms.get(code ?? '');
      const player = room?.players.get(profile.id);
      if (!room || !player) continue;
      player.name = profile.name;
      player.avatar = profile.avatar;
      room.broadcast();
    }
  }

  listPublic(): PublicRoomInfo[] {
    return this.publicRooms()
      .filter((r) => r.players.size < r.settings.maxPlayers)
      .map((r) => ({
        code: r.code,
        format: r.settings.format,
        players: r.connectedCount(),
        maxPlayers: r.settings.maxPlayers,
        phase: r.phase,
        round: r.game?.round ?? 0,
        totalRounds: r.settings.format === 'fuse' ? 0 : r.settings.rounds,
        hostName: r.players.get(r.hostId)?.name ?? '',
      }))
      .sort((a, b) => b.players - a.players)
      .slice(0, 30);
  }

  private destroy(room: Room): void {
    room.destroy();
    this.rooms.delete(room.code);
    for (const map of [this.memberships, this.solos]) {
      for (const [userId, code] of map) if (code === room.code) map.delete(userId);
    }
  }

  sweep(now = Date.now()): void {
    this.deps.seen.sweep(now);
    for (const room of [...this.rooms.values()]) {
      room.sweep(now);
      for (const [userId, code] of this.memberships) {
        if (code === room.code && !room.players.has(userId)) this.memberships.delete(userId);
      }
      // A player whose sockets are all gone is no longer "connected", whatever the count says.
      const empty = ![...room.players.values()].some(isConnected);
      if (room.players.size === 0 && room.emptySince !== null && now - room.emptySince > 10_000) {
        this.destroy(room);
        continue;
      }
      if (!empty || room.emptySince === null) continue;
      const ttl = room.isSolo
        ? EMPTY_TTL.solo
        : room.mode === 'private'
          ? EMPTY_TTL.private
          : room.inProgress
            ? EMPTY_TTL.publicGame
            : EMPTY_TTL.publicLobby;
      if (now - room.emptySince > ttl) this.destroy(room);
    }
  }

  shutdown(): void {
    clearInterval(this.sweeper);
    for (const room of [...this.rooms.values()]) this.destroy(room);
  }
}
