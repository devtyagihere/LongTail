import {
  mergeSettings,
  type GameMode,
  type GameSettings,
  type Phase,
  type Reaction,
  type RoomGoneReason,
  type RoomSnapshot,
  type SettingsPatch,
} from '@longtail/shared';
import type { QuestionBank } from '../questions/bank';
import { pickQuestions } from '../questions/selection';
import { FuseGame } from './fuse';
import { RoundsGame } from './rounds';
import type { SeenTracker } from './seen';
import { isConnected, newPlayer, resetForGame, type FinishedMatch, type GameEngine, type Player, type Profile, type RecordOutcome } from './types';

export interface RoomDeps {
  bank: QuestionBank;
  seen: SeenTracker;
  send(socketId: string, event: 'room:state' | 'room:gone' | 'room:reaction', payload: unknown): void;
  record(match: FinishedMatch): Promise<RecordOutcome>;
  /** Questions these players saw in earlier games, from the database. */
  recentQuestionIds(userIds: string[]): Promise<string[]>;
}

export const ROOM_TIMING = {
  publicStart: 15_000,
  publicStartFull: 4000,
  /** A public room returns to its lobby this long after the results. */
  publicReturn: 30_000,
  hostGrace: 8000,
  /** Seats of players who vanished from a lobby are freed after this. */
  lobbySeat: 90_000,
};

export class Room {
  settings: GameSettings;
  hostId = '';
  readonly players = new Map<string, Player>();
  readonly banned = new Set<string>();
  readonly usedQuestionIds = new Set<string>();
  game: GameEngine | null = null;
  startsAt: number | null = null;
  emptySince: number | null = Date.now();
  destroyed = false;

  private version = 0;
  private starting = false;
  private autoStartTimer: NodeJS.Timeout | null = null;
  private hostTimer: NodeJS.Timeout | null = null;
  private returnTimer: NodeJS.Timeout | null = null;

  constructor(
    readonly code: string,
    readonly mode: GameMode,
    settings: GameSettings,
    readonly deps: RoomDeps,
  ) {
    this.settings = settings;
  }

  /** Single-player session: never joinable, and only the player moves it on. */
  get isSolo(): boolean {
    return this.mode !== 'private' && this.mode !== 'public';
  }

  get phase(): Phase {
    return this.game?.phase ?? 'lobby';
  }

  get inProgress(): boolean {
    return this.game !== null && this.game.phase !== 'finished';
  }

  connectedCount(): number {
    let n = 0;
    for (const p of this.players.values()) if (isConnected(p)) n += 1;
    return n;
  }

  // ---- membership -------------------------------------------------------

  /** Adds a seat, or returns the player's existing one. Returns an error message if refused. */
  seat(profile: Profile): Player | string {
    const existing = this.players.get(profile.id);
    if (existing) return existing;
    if (this.banned.has(profile.id)) return 'The host removed you from this room.';
    if (this.players.size >= (this.isSolo ? 1 : this.settings.maxPlayers)) return 'This room is full.';
    const player = newPlayer(profile, Date.now());
    this.players.set(player.id, player);
    if (!this.hostId) this.hostId = player.id;
    return player;
  }

  attach(playerId: string, socketId: string): void {
    const player = this.players.get(playerId);
    if (!player) return;
    player.sockets.add(socketId);
    player.disconnectedAt = null;
    this.emptySince = null;
    if (playerId === this.hostId && this.hostTimer) {
      clearTimeout(this.hostTimer);
      this.hostTimer = null;
    } else if (!this.isSolo) {
      const host = this.players.get(this.hostId);
      if (host && !isConnected(host) && !this.hostTimer) this.scheduleHostMove();
    }
    this.game?.connectionsChanged();
    this.updateAutoStart();
    this.broadcast();
  }

  detach(socketId: string): void {
    for (const player of this.players.values()) {
      if (!player.sockets.delete(socketId)) continue;
      if (player.sockets.size > 0) return;
      player.disconnectedAt = Date.now();
      if (this.connectedCount() === 0) this.emptySince = Date.now();
      if (player.id === this.hostId && !this.isSolo) this.scheduleHostMove();
      this.game?.connectionsChanged();
      this.updateAutoStart();
      this.broadcast();
      return;
    }
  }

  private scheduleHostMove(): void {
    if (this.hostTimer) clearTimeout(this.hostTimer);
    this.hostTimer = setTimeout(() => {
      this.hostTimer = null;
      const host = this.players.get(this.hostId);
      if (host && isConnected(host)) return;
      const next = this.pickHost(true);
      if (next) {
        this.hostId = next;
        this.broadcast();
      }
    }, ROOM_TIMING.hostGrace);
  }

  private pickHost(connectedOnly = false): string | null {
    const all = [...this.players.values()].sort((a, b) => a.joinedAt - b.joinedAt);
    const connected = all.find(isConnected);
    return connected?.id ?? (connectedOnly ? null : (all[0]?.id ?? null));
  }

  remove(playerId: string): void {
    const player = this.players.get(playerId);
    if (!player) return;
    this.players.delete(playerId);
    if (this.hostId === playerId) this.hostId = this.pickHost() ?? '';
    if (this.connectedCount() === 0) this.emptySince ??= Date.now();
    this.game?.playerLeft(player);
    this.updateAutoStart();
    this.broadcast();
  }

  kick(by: string, targetId: string): string | null {
    if (this.mode !== 'private' || by !== this.hostId) return 'Only the host can remove players.';
    if (targetId === by) return 'You cannot remove yourself.';
    const target = this.players.get(targetId);
    if (!target) return 'That player is not here.';
    this.banned.add(targetId);
    this.gone(target, 'kicked');
    this.remove(targetId);
    return null;
  }

  private gone(player: Player, reason: RoomGoneReason): void {
    for (const socket of player.sockets) this.deps.send(socket, 'room:gone', { code: this.code, reason });
  }

  // ---- lobby ------------------------------------------------------------

  updateSettings(by: string, patch: SettingsPatch): string | null {
    if (this.mode !== 'private') return 'Settings cannot be changed here.';
    if (by !== this.hostId) return 'Only the host can change settings.';
    if (this.inProgress) return 'Settings cannot change during a game.';
    const next = mergeSettings(this.settings, patch);
    if (next.maxPlayers < this.players.size) return `There are already ${this.players.size} players in the room.`;
    this.settings = next;
    this.broadcast();
    return null;
  }

  /** `by` is null when a public lobby starts itself. */
  async start(by: string | null): Promise<string | null> {
    if (by !== null && this.mode === 'private' && by !== this.hostId) return 'Only the host can start the game.';
    if (by !== null && this.mode === 'public') return 'Public games start on their own.';
    if (this.starting || this.inProgress) return 'A game is already running.';
    if (this.settings.format === 'fuse' && this.connectedCount() < 2) return 'Fuse needs at least two players.';
    this.starting = true;
    try {
      const exclude = await this.exclusions();
      if (this.destroyed || this.inProgress) return null;
      this.clearTimers();
      this.game?.dispose();
      if (this.settings.format === 'fuse') {
        this.game = new FuseGame(this, () => this.drawOne(exclude, 8) ?? this.drawOne(exclude, 4));
      } else {
        const questions = pickQuestions(this.deps.bank.all(), {
          count: this.settings.rounds,
          categories: this.settings.categories,
          difficulty: this.settings.difficulty,
          exclude,
        });
        if (questions.length === 0) return 'No questions match these settings.';
        this.game = new RoundsGame(this, { questions });
      }
      this.game.start();
      return null;
    } catch (err) {
      console.error('[room] could not start:', (err as Error).message);
      return 'Could not start the game. Please try again.';
    } finally {
      this.starting = false;
    }
  }

  async exclusions(): Promise<Set<string>> {
    const ids = [...this.players.keys()];
    const out = new Set<string>(this.usedQuestionIds);
    for (const id of ids) for (const q of this.deps.seen.of(id)) out.add(q);
    for (const q of await this.deps.recentQuestionIds(ids)) out.add(q);
    return out;
  }

  /** One unseen question for practice and fuse play. */
  drawOne(exclude: ReadonlySet<string>, minAnswers = 1) {
    const [question] = pickQuestions(this.deps.bank.all(), {
      count: 1,
      categories: this.settings.categories,
      difficulty: this.settings.difficulty,
      exclude: new Set([...exclude, ...this.usedQuestionIds]),
      minAnswers,
    });
    return question ?? null;
  }

  markSeen(questionId: string): void {
    this.usedQuestionIds.add(questionId);
    for (const id of this.players.keys()) this.deps.seen.add(id, questionId);
  }

  rematch(by: string): string | null {
    if (this.isSolo) return 'Start a new session instead.';
    if (this.inProgress) return 'The game is still running.';
    if (this.mode === 'private' && by !== this.hostId) return 'Only the host can start another game.';
    this.toLobby();
    return null;
  }

  private toLobby(): void {
    this.clearTimers();
    this.game?.dispose();
    this.game = null;
    for (const p of this.players.values()) resetForGame(p);
    this.updateAutoStart();
    this.broadcast();
  }

  /** Called by the engine once results are on screen. */
  gameFinished(): void {
    if (this.mode !== 'public') return;
    if (this.returnTimer) clearTimeout(this.returnTimer);
    this.returnTimer = setTimeout(() => {
      this.returnTimer = null;
      if (this.game?.phase === 'finished') this.toLobby();
    }, ROOM_TIMING.publicReturn);
  }

  private updateAutoStart(): void {
    if (this.mode !== 'public' || this.destroyed) return;
    const connected = this.connectedCount();
    if (this.game !== null || connected < 2) {
      this.startsAt = null;
      if (this.autoStartTimer) clearTimeout(this.autoStartTimer);
      this.autoStartTimer = null;
      return;
    }
    const delay = connected >= this.settings.maxPlayers ? ROOM_TIMING.publicStartFull : ROOM_TIMING.publicStart;
    const target = Date.now() + delay;
    if (this.startsAt !== null && this.startsAt <= target) return;
    this.startsAt = target;
    if (this.autoStartTimer) clearTimeout(this.autoStartTimer);
    this.autoStartTimer = setTimeout(() => {
      this.autoStartTimer = null;
      this.startsAt = null;
      void this.start(null);
    }, delay);
  }

  react(by: string, kind: Reaction): void {
    if (!this.players.has(by)) return;
    for (const player of this.players.values()) {
      for (const socket of player.sockets) {
        this.deps.send(socket, 'room:reaction', { code: this.code, playerId: by, kind });
      }
    }
  }

  /**
   * Frees lobby seats held by players who never came back. A lone player keeps
   * theirs (the room's own expiry covers that), so switching apps to share the
   * code does not close the room.
   */
  sweep(now: number): void {
    if (this.inProgress || this.isSolo || this.players.size < 2) return;
    for (const p of [...this.players.values()]) {
      if (p.disconnectedAt !== null && now - p.disconnectedAt > ROOM_TIMING.lobbySeat) this.remove(p.id);
    }
  }

  // ---- state ------------------------------------------------------------

  snapshot(playerId: string): RoomSnapshot {
    const me = this.players.get(playerId);
    const game = this.game;
    return {
      version: this.version,
      code: this.code,
      mode: this.mode,
      phase: this.phase,
      hostId: this.hostId,
      settings: this.settings,
      players: [...this.players.values()]
        .sort((a, b) => a.joinedAt - b.joinedAt)
        .map((p) => ({
          id: p.id,
          name: p.name,
          avatar: p.avatar,
          score: p.score,
          streak: p.streak,
          connected: isConnected(p),
          isHost: p.id === this.hostId,
          locked: p.answer !== null,
          ready: p.ready,
          wins: p.wins,
          roomPoints: p.roomPoints,
          lives: p.lives,
        })),
      round: game?.round ?? 0,
      totalRounds: game ? game.totalRounds : this.settings.format === 'fuse' ? 0 : this.settings.rounds,
      serverNow: Date.now(),
      endsAt: game?.endsAt ?? null,
      startsAt: this.startsAt,
      prompt: game?.promptView() ?? null,
      you: {
        playerId,
        answer: me?.answer
          ? {
              answer: me.answer.answer,
              tier: me.answer.tier,
              points: me.answer.base + me.answer.streakBonus,
              streakBonus: me.answer.streakBonus,
              timeMs: me.answer.timeMs,
            }
          : null,
        rejected: me?.rejected ?? [],
      },
      reveal: game?.revealView() ?? null,
      fuse: game?.fuseView() ?? null,
      final: game?.finalView(playerId) ?? null,
    };
  }

  sendState(player: Player): void {
    if (player.sockets.size === 0) return;
    const snapshot = this.snapshot(player.id);
    for (const socket of player.sockets) this.deps.send(socket, 'room:state', snapshot);
  }

  broadcast(): void {
    if (this.destroyed) return;
    this.version += 1;
    for (const player of this.players.values()) this.sendState(player);
  }

  private clearTimers(): void {
    for (const timer of [this.autoStartTimer, this.returnTimer]) if (timer) clearTimeout(timer);
    this.autoStartTimer = this.returnTimer = null;
    this.startsAt = null;
  }

  destroy(reason: RoomGoneReason = 'closed'): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.clearTimers();
    if (this.hostTimer) clearTimeout(this.hostTimer);
    this.game?.dispose();
    for (const player of this.players.values()) this.gone(player, reason);
    this.players.clear();
  }
}
