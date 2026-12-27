import type { FinalView, PromptView, Question, RevealView, StandingView, SubmitResult } from '@longtail/shared';
import { isStandardRules } from '@longtail/shared';
import { clashPenalties, rankPlayers, scoreAnswer } from './scoring';
import {
  isConnected,
  promptViewOf,
  resetForGame,
  resetForRound,
  revealAnswersOf,
  type DailyRound,
  type DailySession,
  type DailyStanding,
  type FinishedMatch,
  type GameEngine,
  type Player,
} from './types';
import type { Room } from './room';

export const TIMING = {
  countdown: 3000,
  between: 1600,
  /** Allowance for network delay after the visible clock hits zero. */
  grace: 800,
  /** How long a multiplayer reveal stays up if nobody moves on. */
  reveal: 15000,
  /** Pause after the last player locks, so the lock is seen. */
  allLocked: 900,
};

const MAX_ATTEMPTS_PER_ROUND = 60;

export interface RoundsOptions {
  /** Fixed list, or empty when `nextQuestion` supplies them one at a time. */
  questions: Question[];
  nextQuestion?: () => Question | null;
  daily?: DailySession;
}

/**
 * Everyone answers the same prompt at once. Also drives solo, daily (one player,
 * fixed set) and practice (one player, open-ended, no clock).
 */
export class RoundsGame implements GameEngine {
  phase: 'countdown' | 'question' | 'reveal' | 'finished' = 'countdown';
  round = 0;
  endsAt: number | null = null;

  private readonly questions: Question[];
  private readonly endless: boolean;
  private readonly daily: DailySession | null;
  private dailyRounds: DailyRound[] = [];
  private startedAt = 0;
  private gameStartedAt = Date.now();
  private timer: NodeJS.Timeout | null = null;
  private lockTimer: NodeJS.Timeout | null = null;
  private reveal: RevealView | null = null;
  private played: { round: number; question: Question }[] = [];
  private answers: FinishedMatch['answers'] = [];
  private clashCounts = new Map<string, number>();
  private final: {
    standings: StandingView[];
    winnerIds: string[];
    matchId: string | null;
    unlocked: Map<string, string[]>;
    personalBests: Set<string>;
    daily: DailyStanding | null;
  } | null = null;

  constructor(
    private readonly room: Room,
    private readonly options: RoundsOptions,
  ) {
    this.questions = [...options.questions];
    this.endless = Boolean(options.nextQuestion);
    this.daily = options.daily ?? null;
  }

  get totalRounds(): number {
    return this.endless ? 0 : this.questions.length;
  }

  private get current(): Question | null {
    return this.questions[this.round - 1] ?? null;
  }

  private get multiplayer(): boolean {
    return !this.room.isSolo && this.room.players.size > 1;
  }

  start(): void {
    for (const p of this.room.players.values()) resetForGame(p);
    const resume = this.daily ? this.restoreDaily() : null;
    if (this.daily && this.round >= this.questions.length) {
      this.finish();
      return;
    }
    if (resume !== null) this.beginRound(resume);
    else if (this.endless) this.beginRound();
    else this.countdown(TIMING.countdown);
  }

  /**
   * Replays finished rounds of today's challenge. A round that was on screen when the
   * player left keeps its original clock; if that has run out it counts as a miss.
   * Returns the start time to resume with, or null.
   */
  private restoreDaily(): number | null {
    const player = [...this.room.players.values()][0];
    if (!player || !this.daily) return null;
    this.dailyRounds = this.daily.saved.map((r) => ({ ...r }));
    let resume: number | null = null;
    let changed = false;

    this.dailyRounds.forEach((saved, i) => {
      const question = this.questions[i];
      if (!question) return;
      if (!saved.done) {
        const deadline = saved.startedAt + this.room.settings.timeLimit * 1000;
        if (Date.now() < deadline) {
          resume = saved.startedAt;
          return;
        }
        saved.done = true;
        changed = true;
      }
      this.round = i + 1;
      player.streak = saved.answer ? player.streak + 1 : 0;
      player.bestStreak = Math.max(player.bestStreak, player.streak);
      player.score += saved.points;
      this.played.push({ round: this.round, question });
      player.history.push(this.historyEntry(question, saved.answer, saved.tier, saved.points, saved.timeMs, false));
      this.answers.push({
        round: this.round,
        userId: player.id,
        answer: saved.answer,
        tier: saved.tier,
        points: saved.points,
        timeMs: saved.timeMs,
      });
    });
    if (changed) this.persistDaily(this.round >= this.questions.length);
    return resume;
  }

  private historyEntry(
    q: Question,
    answer: string | null,
    tier: Player['history'][number]['tier'],
    points: number,
    timeMs: number | null,
    clashed: boolean,
  ): Player['history'][number] {
    return { round: this.round, questionId: q.id, prompt: q.prompt, category: q.category, answer, tier, points, timeMs, clashed };
  }

  private schedule(ms: number, fn: () => void): void {
    this.clearTimers();
    this.timer = setTimeout(fn, ms);
  }

  private clearTimers(): void {
    if (this.timer) clearTimeout(this.timer);
    if (this.lockTimer) clearTimeout(this.lockTimer);
    this.timer = this.lockTimer = null;
  }

  private countdown(ms: number): void {
    this.phase = 'countdown';
    this.reveal = null;
    this.endsAt = Date.now() + ms;
    this.schedule(ms, () => this.beginRound());
    this.room.broadcast();
  }

  private beginRound(resumedAt?: number): void {
    this.clearTimers();
    if (this.endless) {
      const next = this.options.nextQuestion?.();
      if (!next) {
        this.finish();
        return;
      }
      this.questions.push(next);
    }
    this.round += 1;
    const question = this.current;
    if (!question) {
      this.finish();
      return;
    }
    for (const p of this.room.players.values()) resetForRound(p);
    this.room.markSeen(question.id);

    const now = Date.now();
    this.phase = 'question';
    this.reveal = null;
    this.startedAt = resumedAt ?? now;
    this.endsAt = this.endless ? null : this.startedAt + this.room.settings.timeLimit * 1000;

    if (this.daily && resumedAt === undefined) {
      this.dailyRounds.push({
        questionId: question.id,
        startedAt: this.startedAt,
        done: false,
        answer: null,
        tier: null,
        points: 0,
        timeMs: null,
      });
      this.persistDaily(false);
    }
    if (this.endsAt !== null) this.schedule(Math.max(0, this.endsAt + TIMING.grace - now), () => this.endRound());
    this.room.broadcast();
  }

  submit(player: Player, round: number, text: string): SubmitResult {
    const now = Date.now();
    const question = this.current;
    if (this.phase !== 'question' || round !== this.round || !question) return { accepted: false, reason: 'closed' };
    if (this.endsAt !== null && now > this.endsAt + TIMING.grace) return { accepted: false, reason: 'closed' };
    if (player.answer) return { accepted: false, reason: 'locked' };
    if (player.attempts >= MAX_ATTEMPTS_PER_ROUND || !player.bucket.take(now)) return { accepted: false, reason: 'rate' };
    player.attempts += 1;

    const index = this.room.deps.bank.match(question, text);
    if (index === null) {
      player.rejected.push(text);
      if (player.rejected.length > 12) player.rejected.shift();
      this.room.sendState(player);
      return { accepted: false, reason: 'unknown' };
    }

    const entry = question.answers[index]!;
    const scored = scoreAnswer(entry.tier, player.streak, this.room.settings.streakBonus);
    player.answer = {
      answer: entry.answer,
      tier: entry.tier,
      base: scored.base,
      streakBonus: scored.streakBonus,
      timeMs: Math.max(0, now - this.startedAt),
    };
    this.room.broadcast();
    this.endIfAllLocked();
    return {
      accepted: true,
      answer: entry.answer,
      tier: entry.tier,
      points: scored.base + scored.streakBonus,
      streakBonus: scored.streakBonus,
    };
  }

  private endIfAllLocked(): void {
    if (this.phase !== 'question' || this.lockTimer) return;
    const connected = [...this.room.players.values()].filter(isConnected);
    if (connected.length === 0 || !connected.every((p) => p.answer)) return;
    const round = this.round;
    this.lockTimer = setTimeout(
      () => {
        this.lockTimer = null;
        if (this.round === round) this.endRound();
      },
      this.endless ? 0 : TIMING.allLocked,
    );
  }

  private endRound(): void {
    const question = this.current;
    if (this.phase !== 'question' || !question) return;
    this.clearTimers();

    const players = [...this.room.players.values()];
    const penalties =
      this.room.settings.clash && this.multiplayer
        ? clashPenalties(
            players.map((p) => ({ playerId: p.id, answer: p.answer?.answer ?? null, base: p.answer?.base ?? 0 })),
          )
        : new Map<string, number>();

    const results = players.map((p) => {
      const a = p.answer;
      const penalty = penalties.get(p.id) ?? 0;
      const bonus = a?.streakBonus ?? 0;
      const points = a ? a.base - penalty + bonus : 0;
      p.streak = a ? p.streak + 1 : 0;
      p.bestStreak = Math.max(p.bestStreak, p.streak);
      p.score += points;
      if (penalties.has(p.id)) this.clashCounts.set(p.id, (this.clashCounts.get(p.id) ?? 0) + 1);
      p.history.push(
        this.historyEntry(question, a?.answer ?? null, a?.tier ?? null, points, a?.timeMs ?? null, penalties.has(p.id)),
      );
      this.answers.push({
        round: this.round,
        userId: p.id,
        answer: a?.answer ?? null,
        tier: a?.tier ?? null,
        points,
        timeMs: a?.timeMs ?? null,
      });
      return {
        playerId: p.id,
        answer: a?.answer ?? null,
        tier: a?.tier ?? null,
        base: a?.base ?? 0,
        streakBonus: bonus,
        clashPenalty: penalty,
        points,
        timeMs: a?.timeMs ?? null,
      };
    });

    this.played.push({ round: this.round, question });
    this.reveal = { explanation: question.explanation, answers: revealAnswersOf(question), results };
    this.phase = 'reveal';
    this.endsAt = this.room.isSolo ? null : Date.now() + TIMING.reveal;
    if (this.endsAt !== null) this.schedule(TIMING.reveal, () => this.advance());

    if (this.daily) {
      const saved = this.dailyRounds[this.round - 1];
      const result = results[0];
      if (saved && result) {
        Object.assign(saved, {
          done: true,
          answer: result.answer,
          tier: result.tier,
          points: result.points,
          timeMs: result.timeMs,
        });
        // The last round counts immediately, even if the results are never opened.
        this.persistDaily(this.round >= this.questions.length);
      }
    }
    this.room.broadcast();
  }

  private persistDaily(completed: boolean): void {
    this.daily
      ?.save(this.dailyRounds, completed)
      .catch((err) => console.error('[daily] could not save progress:', err.message));
  }

  next(player: Player, round: number): void {
    if (this.phase !== 'reveal' || round !== this.round) return;
    if (this.room.isSolo || (this.room.mode === 'private' && player.id === this.room.hostId)) {
      this.advance();
      return;
    }
    player.ready = true;
    if (!this.advanceIfAllReady()) this.room.broadcast();
  }

  private advanceIfAllReady(): boolean {
    const connected = [...this.room.players.values()].filter(isConnected);
    if (connected.length === 0 || !connected.every((p) => p.ready)) return false;
    this.advance();
    return true;
  }

  private advance(): void {
    if (this.phase !== 'reveal') return;
    this.clearTimers();
    if (this.endless) this.beginRound();
    else if (this.round >= this.questions.length) this.finish();
    else this.countdown(TIMING.between);
  }

  giveUp(_player: Player, round: number): void {
    if (this.endless && this.phase === 'question' && round === this.round) this.endRound();
  }

  /** Ends an open-ended or single-player session early. */
  quit(): void {
    if (this.room.isSolo && !this.daily && this.phase !== 'finished') this.finish();
  }

  connectionsChanged(): void {
    if (this.phase === 'question') this.endIfAllLocked();
    else if (this.phase === 'reveal' && !this.room.isSolo) this.advanceIfAllReady();
  }

  playerLeft(): void {
    this.connectionsChanged();
  }

  private finish(): void {
    if (this.phase === 'finished') return;
    this.clearTimers();
    this.phase = 'finished';
    this.endsAt = null;
    this.reveal = null;

    const players = [...this.room.players.values()];
    const ranked = rankPlayers(
      players.map((p) => {
        const answered = p.history.filter((h) => h.answer !== null);
        const best = answered.reduce<(typeof answered)[number] | null>(
          (top, h) => (!top || h.points > top.points ? h : top),
          null,
        );
        return {
          playerId: p.id,
          name: p.name,
          avatar: p.avatar,
          score: p.score,
          answered: answered.length,
          bestRound: best?.points ?? 0,
          bestTier: best?.tier ?? null,
          bestAnswer: best?.answer ?? null,
          totalTimeMs: answered.reduce((sum, h) => sum + (h.timeMs ?? 0), 0),
          clashes: this.clashCounts.get(p.id) ?? 0,
          lives: null,
        };
      }),
    );
    const standings: StandingView[] = ranked.map(({ bestRound: _best, ...s }) => s);
    const winnerIds = this.multiplayer ? standings.filter((s) => s.rank === 1 && s.score > 0).map((s) => s.playerId) : [];

    for (const p of players) {
      p.roomPoints += p.score;
      if (winnerIds.includes(p.id)) p.wins += 1;
    }
    this.final = { standings, winnerIds, matchId: null, unlocked: new Map(), personalBests: new Set(), daily: null };
    this.room.broadcast();
    this.room.gameFinished();
    void this.record();
  }

  private async record(): Promise<void> {
    const final = this.final;
    if (!final || this.played.length === 0 || this.room.mode === 'practice') return;
    const players = [...this.room.players.values()];
    const match: FinishedMatch = {
      mode: this.room.mode,
      format: 'rounds',
      roomCode: this.room.isSolo ? null : this.room.code,
      settings: this.room.settings,
      ranked: isStandardRules(this.room.settings) && this.played.length === this.room.settings.rounds,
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
        bestStreak: players.find((p) => p.id === playerId)?.bestStreak ?? 0,
      })),
      answers: this.answers,
      winnerIds: final.winnerIds,
      questionStats: this.played.map(({ round, question }) => {
        const rows = this.answers.filter((a) => a.round === round);
        return { questionId: question.id, asked: rows.length, answered: rows.filter((a) => a.answer !== null).length };
      }),
    };

    try {
      const outcome = await this.room.deps.record(match);
      if (this.daily && players[0]) {
        await this.daily.save(this.dailyRounds, true);
        final.daily = await this.daily.standing(players[0].id);
      }
      final.matchId = outcome.matchId;
      final.unlocked = outcome.unlocked;
      final.personalBests = outcome.personalBests;
      this.room.broadcast();
    } catch (err) {
      console.error('[match] could not record result:', (err as Error).message);
    }
  }

  promptView(): PromptView | null {
    const q = this.current;
    return q && (this.phase === 'question' || this.phase === 'reveal') ? promptViewOf(q) : null;
  }

  revealView(): RevealView | null {
    return this.phase === 'reveal' ? this.reveal : null;
  }

  fuseView(): null {
    return null;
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
      personalBest: final.personalBests.has(playerId),
      daily: final.daily
        ? {
            date: final.daily.date,
            number: final.daily.number,
            rank: final.daily.rank,
            players: final.daily.players,
            beaten: final.daily.beaten,
          }
        : null,
    };
  }

  dispose(): void {
    this.clearTimers();
  }
}
