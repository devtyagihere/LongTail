import type {
  FinalView,
  FuseEvent,
  FuseView,
  PromptView,
  Question,
  RevealView,
  StandingView,
  SubmitResult,
  TierId,
} from '@longtail/shared';
import { FUSE_METER, tierById } from '@longtail/shared';
import {
  isConnected,
  promptViewOf,
  resetForGame,
  revealAnswersOf,
  type FinishedMatch,
  type GameEngine,
  type Player,
} from './types';
import type { Room } from './room';

export const FUSE_TIMING = {
  countdown: 3000,
  /** The hidden fuse burns for a random time in this range. */
  minFuse: 10_000,
  maxFuse: 30_000,
  /** Whoever receives the fuse gets at least this long. */
  minTurn: 8000,
  /** A disconnected holder is not waited for longer than this. */
  awayTurn: 7000,
  afterPop: 5000,
};

const MAX_LIVES = 5;

/**
 * Turn-based survival: name something that fits and has not been said, to pass the
 * fuse on. Whoever holds it when it blows loses a life. Clients are never told when.
 */
export class FuseGame implements GameEngine {
  phase: 'countdown' | 'question' | 'reveal' | 'finished' = 'countdown';
  round = 0;
  readonly totalRounds = 0;
  endsAt: number | null = null;

  private question: Question | null = null;
  private used: { answer: string; tier: TierId; playerId: string }[] = [];
  private order: string[] = [];
  private turn: string | null = null;
  private turnStartedAt = 0;
  private explodeAt = 0;
  private events: FuseEvent[] = [];
  private seq = 0;
  private eliminated: string[] = [];
  private meters = new Map<string, number>();
  private timer: NodeJS.Timeout | null = null;
  private readonly gameStartedAt = Date.now();
  private played: { round: number; question: Question }[] = [];
  private answers: FinishedMatch['answers'] = [];
  private final: {
    standings: StandingView[];
    winnerIds: string[];
    matchId: string | null;
    unlocked: Map<string, string[]>;
  } | null = null;

  constructor(
    private readonly room: Room,
    private readonly nextQuestion: () => Question | null,
    private readonly rng: () => number = Math.random,
  ) {}

  start(): void {
    const starters = [...this.room.players.values()].filter(isConnected);
    for (const p of this.room.players.values()) resetForGame(p);
    for (const p of starters) p.lives = this.room.settings.lives;
    this.order = starters.map((p) => p.id);
    for (let i = this.order.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [this.order[i], this.order[j]] = [this.order[j]!, this.order[i]!];
    }
    this.phase = 'countdown';
    this.endsAt = Date.now() + FUSE_TIMING.countdown;
    this.schedule(FUSE_TIMING.countdown, () => this.newPrompt(this.order[0]!));
    this.room.broadcast();
  }

  private schedule(ms: number, fn: () => void): void {
    this.clear();
    this.timer = setTimeout(fn, ms);
  }

  private clear(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private alive(): string[] {
    return this.order.filter((id) => (this.room.players.get(id)?.lives ?? 0) > 0);
  }

  /** The next surviving player after `id` in seating order. */
  private after(id: string): string | null {
    const start = this.order.indexOf(id);
    for (let step = 1; step <= this.order.length; step++) {
      const candidate = this.order[(start + step) % this.order.length]!;
      if ((this.room.players.get(candidate)?.lives ?? 0) > 0) return candidate;
    }
    return null;
  }

  private emit(type: FuseEvent['type'], playerId: string, text?: string): void {
    this.events.push({ seq: ++this.seq, type, playerId, ...(text ? { text } : {}) });
    if (this.events.length > 8) this.events.shift();
  }

  private drawPrompt(): boolean {
    const question = this.nextQuestion();
    if (!question) return false;
    this.question = question;
    this.used = [];
    this.round += 1;
    this.played.push({ round: this.round, question });
    this.room.markSeen(question.id);
    return true;
  }

  private newPrompt(turn: string): void {
    if (this.alive().length < 2 || !this.drawPrompt()) {
      this.finish();
      return;
    }
    for (const p of this.room.players.values()) p.rejected = [];
    this.phase = 'question';
    this.endsAt = null;
    const now = Date.now();
    this.explodeAt = now + FUSE_TIMING.minFuse + this.rng() * (FUSE_TIMING.maxFuse - FUSE_TIMING.minFuse);
    this.emit('prompt', turn);
    this.giveTurn(turn, now);
    this.room.broadcast();
  }

  private giveTurn(id: string, now: number): void {
    this.turn = id;
    this.turnStartedAt = now;
    const holder = this.room.players.get(id);
    if (holder) {
      holder.attempts = 0;
      holder.rejected = [];
      this.explodeAt = Math.max(this.explodeAt, now + FUSE_TIMING.minTurn);
      if (!isConnected(holder)) this.explodeAt = Math.min(this.explodeAt, now + FUSE_TIMING.awayTurn);
    }
    this.schedule(Math.max(0, this.explodeAt - now), () => this.pop());
  }

  submit(player: Player, round: number, text: string): SubmitResult {
    const now = Date.now();
    const question = this.question;
    if (this.phase !== 'question' || round !== this.round || !question) return { accepted: false, reason: 'closed' };
    if (player.id !== this.turn) return { accepted: false, reason: 'turn' };
    if (now >= this.explodeAt) return { accepted: false, reason: 'closed' };
    if (player.attempts >= 40 || !player.bucket.take(now)) return { accepted: false, reason: 'rate' };
    player.attempts += 1;

    const index = this.room.deps.bank.match(question, text);
    const entry = index === null ? null : question.answers[index]!;
    if (!entry || this.used.some((u) => u.answer === entry.answer)) {
      player.rejected.push(text);
      if (player.rejected.length > 12) player.rejected.shift();
      this.emit('reject', player.id, text);
      this.room.broadcast();
      return { accepted: false, reason: entry ? 'used' : 'unknown' };
    }

    const points = tierById(entry.tier).points;
    this.used.push({ answer: entry.answer, tier: entry.tier, playerId: player.id });
    player.score += points;
    player.streak += 1;
    player.bestStreak = Math.max(player.bestStreak, player.streak);
    this.record(player, question, entry.answer, entry.tier, points, now - this.turnStartedAt);
    this.emit('pass', player.id, entry.answer);
    this.fillMeter(player, points);

    const next = this.after(player.id);
    if (next && this.used.length >= question.answers.length) {
      // The list is exhausted: new prompt, same fuse.
      if (!this.drawPrompt()) {
        this.finish();
        return { accepted: true, answer: entry.answer, tier: entry.tier, points };
      }
      this.emit('prompt', next);
    }
    if (next) this.giveTurn(next, now);
    this.room.broadcast();
    return { accepted: true, answer: entry.answer, tier: entry.tier, points };
  }

  /** Rarer answers fill the meter faster. A full one earns a spare life, or waits until there is room. */
  private fillMeter(player: Player, points: number): void {
    const meter = (this.meters.get(player.id) ?? 0) + points;
    if (meter >= FUSE_METER && player.lives !== null && player.lives < MAX_LIVES) {
      player.lives += 1;
      this.meters.set(player.id, meter - FUSE_METER);
      this.emit('life', player.id);
    } else this.meters.set(player.id, Math.min(meter, FUSE_METER));
  }

  private record(player: Player, q: Question, answer: string, tier: TierId, points: number, timeMs: number): void {
    player.history.push({
      round: this.round,
      questionId: q.id,
      prompt: q.prompt,
      category: q.category,
      answer,
      tier,
      points,
      timeMs,
      clashed: false,
    });
    this.answers.push({ round: this.round, userId: player.id, answer, tier, points, timeMs });
  }

  private pop(): void {
    if (this.phase !== 'question' || !this.turn || !this.question) return;
    this.clear();
    const holder = this.room.players.get(this.turn);
    const holderId = this.turn;
    if (holder && holder.lives !== null) {
      holder.lives -= 1;
      holder.streak = 0;
      this.emit('pop', holderId);
      if (holder.lives <= 0) {
        this.eliminated.push(holderId);
        this.emit('out', holderId);
      }
    }
    if (this.alive().length < 2) {
      this.finish();
      return;
    }
    this.phase = 'reveal';
    this.endsAt = Date.now() + FUSE_TIMING.afterPop;
    const next = this.after(holderId)!;
    this.schedule(FUSE_TIMING.afterPop, () => this.newPrompt(next));
    this.room.broadcast();
  }

  next(): void {}

  giveUp(): void {}

  quit(): void {}

  connectionsChanged(): void {
    if (this.phase !== 'question' || !this.turn) return;
    const holder = this.room.players.get(this.turn);
    const now = Date.now();
    if (holder && !isConnected(holder) && this.explodeAt > now + FUSE_TIMING.awayTurn) {
      this.explodeAt = now + FUSE_TIMING.awayTurn;
      this.schedule(FUSE_TIMING.awayTurn, () => this.pop());
    }
  }

  playerLeft(player: Player): void {
    if (this.phase === 'finished' || !this.order.includes(player.id)) return;
    this.eliminated.push(player.id);
    const wasTurn = this.turn === player.id;
    const next = wasTurn ? this.after(player.id) : null;
    this.order = this.order.filter((id) => id !== player.id);
    if (this.alive().length < 2) {
      this.finish();
      return;
    }
    if (wasTurn && this.phase === 'question' && next) this.giveTurn(next, Date.now());
    this.room.broadcast();
  }

  private finish(): void {
    if (this.phase === 'finished') return;
    this.clear();
    this.phase = 'finished';
    this.endsAt = null;

    const participants = [...this.room.players.values()].filter((p) => p.lives !== null);
    // Survivors first, then the last eliminated, and so on.
    const outAt = (id: string) => {
      const i = this.eliminated.indexOf(id);
      return i < 0 ? Number.POSITIVE_INFINITY : i;
    };
    participants.sort((a, b) => outAt(b.id) - outAt(a.id) || b.score - a.score);

    const standings: StandingView[] = participants.map((p, i) => {
      const best = p.history.reduce<Player['history'][number] | null>(
        (top, h) => (!top || h.points > top.points ? h : top),
        null,
      );
      return {
        playerId: p.id,
        name: p.name,
        avatar: p.avatar,
        rank: i + 1,
        score: p.score,
        answered: p.history.length,
        bestTier: best?.tier ?? null,
        bestAnswer: best?.answer ?? null,
        totalTimeMs: p.history.reduce((sum, h) => sum + (h.timeMs ?? 0), 0),
        clashes: 0,
        lives: p.lives,
      };
    });
    const winnerIds = standings[0] && (standings[0].lives ?? 0) > 0 ? [standings[0].playerId] : [];
    for (const p of participants) {
      p.roomPoints += p.score;
      if (winnerIds.includes(p.id)) p.wins += 1;
    }
    this.final = { standings, winnerIds, matchId: null, unlocked: new Map() };
    this.room.broadcast();
    this.room.gameFinished();
    void this.save();
  }

  private async save(): Promise<void> {
    const final = this.final;
    if (!final || this.answers.length === 0) return;
    // One row per player per prompt: their best answer on it.
    const best = new Map<string, FinishedMatch['answers'][number]>();
    for (const a of this.answers) {
      const key = `${a.round}:${a.userId}`;
      const current = best.get(key);
      if (!current || a.points > current.points) best.set(key, a);
    }
    const players = this.room.players;
    try {
      const outcome = await this.room.deps.record({
        mode: this.room.mode,
        format: 'fuse',
        roomCode: this.room.code,
        settings: this.room.settings,
        ranked: false,
        startedAt: this.gameStartedAt,
        rounds: this.played.map(({ round, question }) => ({
          round,
          questionId: question.id,
          prompt: question.prompt,
          category: question.category,
        })),
        players: final.standings.map(({ playerId, name: _n, avatar: _a, ...rest }) => ({
          ...rest,
          userId: playerId,
          bestStreak: players.get(playerId)?.bestStreak ?? 0,
        })),
        answers: [...best.values()],
        winnerIds: final.winnerIds,
        questionStats: [],
      });
      final.matchId = outcome.matchId;
      final.unlocked = outcome.unlocked;
      this.room.broadcast();
    } catch (err) {
      console.error('[match] could not record result:', (err as Error).message);
    }
  }

  promptView(): PromptView | null {
    return this.question && (this.phase === 'question' || this.phase === 'reveal') ? promptViewOf(this.question) : null;
  }

  revealView(): RevealView | null {
    if (this.phase !== 'reveal' || !this.question) return null;
    return { explanation: this.question.explanation, answers: revealAnswersOf(this.question), results: [] };
  }

  fuseView(): FuseView | null {
    if (this.phase === 'countdown') {
      return { turnPlayerId: null, turnStartedAt: 0, order: this.order, used: [], events: [], meters: {} };
    }
    return {
      turnPlayerId: this.phase === 'question' ? this.turn : null,
      turnStartedAt: this.turnStartedAt,
      order: this.order,
      used: this.used,
      events: this.events,
      meters: Object.fromEntries(this.meters),
    };
  }

  finalView(playerId: string): FinalView | null {
    const final = this.final;
    if (!final) return null;
    const player = this.room.players.get(playerId);
    return {
      standings: final.standings,
      winnerIds: final.winnerIds,
      recap: (player?.history ?? []).map(({ round, questionId, prompt, category, answer, tier, points }) => ({
        round,
        questionId,
        prompt,
        category,
        answer,
        tier,
        points,
      })),
      matchId: final.matchId,
      unlocked: final.unlocked.get(playerId) ?? [],
      personalBest: false,
      daily: null,
    };
  }

  dispose(): void {
    this.clear();
  }
}
