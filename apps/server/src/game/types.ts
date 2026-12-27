import type {
  Avatar,
  CategorySlug,
  FinalView,
  FuseView,
  GameMode,
  GameSettings,
  Phase,
  PromptView,
  Question,
  RevealView,
  StandingView,
  SubmitResult,
  TierId,
} from '@longtail/shared';
import { TokenBucket } from './rateLimit';

export interface Profile {
  id: string;
  name: string;
  avatar: Avatar;
}

export interface Locked {
  answer: string;
  tier: TierId;
  base: number;
  streakBonus: number;
  timeMs: number;
}

export interface PlayerRound {
  round: number;
  questionId: string;
  prompt: string;
  category: CategorySlug;
  answer: string | null;
  tier: TierId | null;
  points: number;
  timeMs: number | null;
  clashed: boolean;
}

export interface Player extends Profile {
  sockets: Set<string>;
  joinedAt: number;
  disconnectedAt: number | null;
  /** Tally across every game played in this room. */
  wins: number;
  roomPoints: number;
  // Current game.
  score: number;
  streak: number;
  bestStreak: number;
  history: PlayerRound[];
  lives: number | null;
  // Current round.
  ready: boolean;
  answer: Locked | null;
  rejected: string[];
  attempts: number;
  bucket: TokenBucket;
}

export function newPlayer(profile: Profile, now: number): Player {
  return {
    id: profile.id,
    name: profile.name,
    avatar: profile.avatar,
    sockets: new Set(),
    joinedAt: now,
    disconnectedAt: now,
    wins: 0,
    roomPoints: 0,
    score: 0,
    streak: 0,
    bestStreak: 0,
    history: [],
    lives: null,
    ready: false,
    answer: null,
    rejected: [],
    attempts: 0,
    bucket: new TokenBucket(5, 2),
  };
}

export function resetForGame(player: Player): void {
  player.score = 0;
  player.streak = 0;
  player.bestStreak = 0;
  player.history = [];
  player.lives = null;
  resetForRound(player);
}

export function resetForRound(player: Player): void {
  player.ready = false;
  player.answer = null;
  player.rejected = [];
  player.attempts = 0;
}

export const isConnected = (player: Player): boolean => player.sockets.size > 0;

/** A finished game, ready to be written to the database. */
export interface FinishedMatch {
  mode: GameMode;
  format: 'rounds' | 'fuse';
  roomCode: string | null;
  settings: GameSettings;
  ranked: boolean;
  startedAt: number;
  rounds: { round: number; questionId: string; prompt: string; category: CategorySlug }[];
  players: (Omit<StandingView, 'name' | 'avatar' | 'playerId'> & { userId: string; bestStreak: number })[];
  answers: {
    round: number;
    userId: string;
    answer: string | null;
    tier: TierId | null;
    points: number;
    timeMs: number | null;
  }[];
  winnerIds: string[];
  questionStats: { questionId: string; asked: number; answered: number }[];
}

export interface RecordOutcome {
  matchId: string;
  unlocked: Map<string, string[]>;
  personalBests: Set<string>;
}

export interface DailyRound {
  questionId: string;
  startedAt: number;
  done: boolean;
  answer: string | null;
  tier: TierId | null;
  points: number;
  timeMs: number | null;
}

export interface DailyStanding {
  date: string;
  number: number;
  rank: number;
  players: number;
  /** How many of today's finishers scored less. */
  beaten: number;
}

/** Persists one player's progress through today's challenge. */
export interface DailySession {
  date: string;
  number: number;
  saved: DailyRound[];
  save(rounds: DailyRound[], completed: boolean): Promise<void>;
  standing(userId: string): Promise<DailyStanding>;
}

export interface GameEngine {
  readonly phase: Exclude<Phase, 'lobby'>;
  readonly round: number;
  readonly totalRounds: number;
  readonly endsAt: number | null;
  start(): void;
  submit(player: Player, round: number, text: string): SubmitResult;
  next(player: Player, round: number): void;
  giveUp(player: Player, round: number): void;
  quit(): void;
  connectionsChanged(): void;
  playerLeft(player: Player): void;
  promptView(): PromptView | null;
  revealView(): RevealView | null;
  fuseView(): FuseView | null;
  finalView(playerId: string): FinalView | null;
  dispose(): void;
}

export function promptViewOf(q: Question): PromptView {
  return { id: q.id, text: q.prompt, category: q.category, difficulty: q.difficulty, answerCount: q.answers.length };
}

export function revealAnswersOf(q: Question): { answer: string; tier: TierId }[] {
  return q.answers
    .map((a) => ({ answer: a.answer, tier: a.tier }))
    .sort((a, b) => b.tier - a.tier || a.answer.localeCompare(b.answer));
}
