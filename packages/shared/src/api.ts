import { z } from 'zod';
import type { AchievementDef } from './achievements';
import { AVATAR_COLORS, AVATAR_SHAPES, type Avatar } from './avatars';
import type { CategorySlug } from './categories';
import type { GameFormat } from './settings';
import type { GameMode, Phase, StandingView } from './state';
import type { TierId } from './tiers';

export const nameSchema = z
  .string()
  .transform((s) => s.replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim())
  .pipe(z.string().min(2, 'At least 2 characters').max(20, 'At most 20 characters'));

export const avatarSchema = z.object({
  shape: z.enum(AVATAR_SHAPES),
  color: z.enum(AVATAR_COLORS),
});

export const profileSchema = z.object({ name: nameSchema, avatar: avatarSchema }).partial().strict();

export interface UserProfile {
  id: string;
  name: string;
  avatar: Avatar;
  isGuest: boolean;
}

export interface AuthResponse {
  token: string;
  user: UserProfile;
}

export interface AppConfig {
  googleClientId: string | null;
  questionCount: number;
  categoryCounts: Partial<Record<CategorySlug, number>>;
}

export interface PublicRoomInfo {
  code: string;
  format: GameFormat;
  players: number;
  maxPlayers: number;
  phase: Phase;
  round: number;
  totalRounds: number;
  hostName: string;
}

export interface DailyStatus {
  date: string;
  number: number;
  state: 'new' | 'in-progress' | 'done';
  score: number | null;
  roundsPlayed: number;
  totalRounds: number;
  resetsAt: number;
  players: number;
  streak: number;
  /** Tier reached in each finished round, 0 for a miss. */
  marks: number[];
}

export type LeaderboardBoard = 'best' | 'total' | 'wins' | 'daily';
export type LeaderboardPeriod = 'all' | 'week';

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  avatar: Avatar;
  value: number;
  games: number;
}

export interface LeaderboardResponse {
  board: LeaderboardBoard;
  period: LeaderboardPeriod;
  entries: LeaderboardEntry[];
  you: LeaderboardEntry | null;
}

export interface MatchSummary {
  id: string;
  mode: GameMode;
  format: GameFormat;
  finishedAt: string;
  rounds: number;
  players: number;
  score: number;
  rank: number;
  winnerName: string | null;
}

export interface MatchDetail extends MatchSummary {
  standings: StandingView[];
  answers: {
    round: number;
    questionId: string;
    prompt: string;
    category: CategorySlug;
    answer: string | null;
    tier: TierId | null;
    points: number;
  }[];
}

export interface StatsResponse {
  games: number;
  multiplayerGames: number;
  wins: number;
  averageScore: number;
  bestScore: number;
  totalPoints: number;
  answerRate: number;
  averageTimeMs: number;
  bestStreak: number;
  dailyStreak: number;
  longestDailyStreak: number;
  tierCounts: Record<TierId, number>;
  categories: { slug: CategorySlug; rounds: number; averagePoints: number; answerRate: number }[];
}

export interface AchievementView extends AchievementDef {
  earnedAt: string | null;
}

export const REPORT_REASONS = [
  { id: 'missing-answer', label: 'My answer should count' },
  { id: 'wrong-answer', label: 'A listed answer is wrong' },
  { id: 'factual-error', label: 'The explanation is wrong' },
  { id: 'unclear', label: 'The prompt is unclear' },
  { id: 'offensive', label: 'Offensive or inappropriate' },
  { id: 'other', label: 'Something else' },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]['id'];

const reportReasonIds = REPORT_REASONS.map((r) => r.id) as [ReportReason, ...ReportReason[]];

export const reportSchema = z
  .object({
    questionId: z.string().min(1).max(100),
    reason: z.enum(reportReasonIds),
    answerText: z.string().trim().max(80).optional(),
    note: z.string().trim().max(500).optional(),
  })
  .strict();

export type ReportInput = z.infer<typeof reportSchema>;

export interface AdminReport {
  id: number;
  questionId: string;
  prompt: string;
  reason: ReportReason;
  answerText: string | null;
  note: string | null;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: string;
  reporter: string;
}
