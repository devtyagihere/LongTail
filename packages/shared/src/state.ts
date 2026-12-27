import type { Avatar } from './avatars';
import type { CategorySlug, Difficulty } from './categories';
import type { GameSettings } from './settings';
import type { TierId } from './tiers';

export type GameMode = 'solo' | 'custom' | 'daily' | 'practice' | 'private' | 'public';
export type Phase = 'lobby' | 'countdown' | 'question' | 'reveal' | 'finished';

export interface PlayerView {
  id: string;
  name: string;
  avatar: Avatar;
  score: number;
  streak: number;
  connected: boolean;
  isHost: boolean;
  /** Has a locked answer for the current round. */
  locked: boolean;
  /** Has asked to move on from the reveal. */
  ready: boolean;
  /** Tally across every game played in this room. */
  wins: number;
  roomPoints: number;
  /** Fuse format only. */
  lives: number | null;
}

export interface PromptView {
  id: string;
  text: string;
  category: CategorySlug;
  difficulty: Difficulty;
  answerCount: number;
}

export interface RevealAnswer {
  answer: string;
  tier: TierId;
}

export interface RoundResultView {
  playerId: string;
  answer: string | null;
  tier: TierId | null;
  base: number;
  streakBonus: number;
  clashPenalty: number;
  points: number;
  timeMs: number | null;
}

export interface RevealView {
  explanation: string;
  answers: RevealAnswer[];
  results: RoundResultView[];
}

export interface LockedAnswer {
  answer: string;
  tier: TierId;
  points: number;
  streakBonus: number;
  timeMs: number;
}

export interface YouView {
  playerId: string;
  answer: LockedAnswer | null;
  /** Guesses rejected this round, newest last. */
  rejected: string[];
}

export interface RoundRecap {
  round: number;
  questionId: string;
  prompt: string;
  category: CategorySlug;
  answer: string | null;
  tier: TierId | null;
  points: number;
}

export interface StandingView {
  playerId: string;
  name: string;
  avatar: Avatar;
  rank: number;
  score: number;
  answered: number;
  bestTier: TierId | null;
  bestAnswer: string | null;
  totalTimeMs: number;
  clashes: number;
  lives: number | null;
}

export interface FinalView {
  standings: StandingView[];
  winnerIds: string[];
  /** The viewer's own rounds. */
  recap: RoundRecap[];
  matchId: string | null;
  /** Achievement ids the viewer unlocked in this game. */
  unlocked: string[];
  personalBest: boolean;
  daily: { date: string; number: number; rank: number; players: number; beaten: number } | null;
}

export interface FuseEvent {
  seq: number;
  type: 'pass' | 'pop' | 'reject' | 'life' | 'prompt' | 'out';
  playerId: string;
  text?: string;
}

export interface FuseView {
  turnPlayerId: string | null;
  turnStartedAt: number;
  order: string[];
  used: { answer: string; tier: TierId; playerId: string }[];
  events: FuseEvent[];
  /** Each player's points towards their next spare life. */
  meters: Record<string, number>;
}

export interface RoomSnapshot {
  version: number;
  code: string;
  mode: GameMode;
  phase: Phase;
  hostId: string;
  settings: GameSettings;
  players: PlayerView[];
  round: number;
  /** 0 means open-ended (practice and fuse). */
  totalRounds: number;
  serverNow: number;
  /** When the current phase ends by itself. null means it waits for a person. */
  endsAt: number | null;
  /** Public lobbies: when the game will start on its own. */
  startsAt: number | null;
  prompt: PromptView | null;
  you: YouView;
  reveal: RevealView | null;
  fuse: FuseView | null;
  final: FinalView | null;
}

export type RoomGoneReason = 'kicked' | 'closed' | 'expired';
