import { z } from 'zod';
import { settingsPatchSchema } from './settings';

/** Join codes use consonants only, so a code never spells a word. */
export const ROOM_CODE_ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ';
export const ROOM_CODE_LENGTH = 4;

export const joinCodeSchema = z
  .string()
  .trim()
  .transform((s) => s.toUpperCase())
  .pipe(z.string().regex(/^[BCDFGHJKLMNPQRSTVWXZ]{4}$/, 'Room codes are 4 letters'));

const roomId = z.string().min(4).max(48);
const round = z.number().int().min(0).max(10_000);

export const REACTIONS = ['nice', 'wow', 'oof', 'ha', 'gg'] as const;
export type Reaction = (typeof REACTIONS)[number];

export const SOLO_MODES = ['solo', 'custom', 'daily', 'practice'] as const;
export type SoloMode = (typeof SOLO_MODES)[number];

export const clientEventSchemas = {
  'room:create': z.object({ settings: settingsPatchSchema.optional() }).strict(),
  'room:join': z.object({ code: joinCodeSchema }).strict(),
  /** With a code: re-attach after a dropped connection. Without: ask what was in progress. */
  'room:resume': z.object({ code: roomId.optional() }).strict(),
  'room:leave': z.object({ code: roomId }).strict(),
  /** The page showing this room was closed or left; the seat is kept. */
  'room:away': z.object({ code: roomId }).strict(),
  'room:settings': z.object({ code: roomId, settings: settingsPatchSchema }).strict(),
  'room:kick': z.object({ code: roomId, playerId: z.string().min(1).max(64) }).strict(),
  'room:start': z.object({ code: roomId }).strict(),
  'room:rematch': z.object({ code: roomId }).strict(),
  'match:quick': z.object({ format: z.enum(['rounds', 'fuse']).default('rounds') }).strict(),
  'solo:start': z.object({ mode: z.enum(SOLO_MODES), settings: settingsPatchSchema.optional() }).strict(),
  'game:submit': z.object({ code: roomId, round, text: z.string().trim().min(1).max(80) }).strict(),
  'game:next': z.object({ code: roomId, round }).strict(),
  'game:reveal': z.object({ code: roomId, round }).strict(),
  'game:end': z.object({ code: roomId }).strict(),
  'room:react': z.object({ code: roomId, kind: z.enum(REACTIONS) }).strict(),
} as const;

export type ClientEventName = keyof typeof clientEventSchemas;
export type ClientEventInput<E extends ClientEventName> = z.input<(typeof clientEventSchemas)[E]>;
export type ClientEventPayload<E extends ClientEventName> = z.output<(typeof clientEventSchemas)[E]>;

export type Ack<T = object> = ({ ok: true } & T) | { ok: false; error: string; code?: string };

export type SubmitRejection =
  | 'unknown' // not on the list
  | 'used' // fuse: already said this round
  | 'locked' // you already have an answer
  | 'closed' // the round is not accepting answers
  | 'turn' // fuse: not your turn
  | 'rate'; // too many guesses too fast

export interface SubmitResult {
  accepted: boolean;
  reason?: SubmitRejection;
  answer?: string;
  tier?: 1 | 2 | 3 | 4 | 5 | 6;
  points?: number;
  streakBonus?: number;
}
