import { createHash, timingSafeEqual } from 'node:crypto';
import type { UserProfile } from '@longtail/shared';
import type { NextFunction, Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type { Tokens } from '../auth/tokens';
import type { Db } from '../db/client';
import { getUser } from '../repositories/users';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Parses input or fails with a readable 400. */
export function read<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const parsed = schema.safeParse(value ?? {});
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  throw new HttpError(400, `${issue?.path.join('.') || 'request'}: ${issue?.message ?? 'invalid'}`);
}

export const limiter = (limit: number, windowMinutes: number) =>
  rateLimit({
    windowMs: windowMinutes * 60_000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many requests. Please wait a little.' },
  });

export function userMiddleware(db: Db, tokens: Tokens) {
  const lookup = async (req: Request): Promise<UserProfile | null> => {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) return null;
    const id = await tokens.verify(header.slice(7));
    return id ? getUser(db, id) : null;
  };
  return {
    lookup,
    async required(req: Request, res: Response, next: NextFunction) {
      const user = await lookup(req);
      if (!user) throw new HttpError(401, 'Please reload the page to sign in again.');
      res.locals.user = user;
      next();
    },
    async optional(req: Request, res: Response, next: NextFunction) {
      res.locals.user = await lookup(req);
      next();
    },
  };
}

export type UserMiddleware = ReturnType<typeof userMiddleware>;

const digest = (value: string) => createHash('sha256').update(value).digest();

export function requireAdmin(adminToken: string | null) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!adminToken) throw new HttpError(503, 'The admin panel is off. Set ADMIN_TOKEN on the server to use it.');
    const header = req.headers.authorization ?? '';
    const given = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!timingSafeEqual(digest(given), digest(adminToken))) throw new HttpError(401, 'Wrong admin token.');
    next();
  };
}
