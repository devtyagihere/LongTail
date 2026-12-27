import { avatarSchema, nameSchema, profileSchema, type AuthResponse } from '@longtail/shared';
import { Router } from 'express';
import { z } from 'zod';
import type { GoogleVerifier } from '../auth/google';
import type { Tokens } from '../auth/tokens';
import type { Db } from '../db/client';
import type { RoomManager } from '../game/manager';
import { createUser, findByGoogleSub, linkGoogle, updateUser } from '../repositories/users';
import { HttpError, limiter, read, type UserMiddleware } from './middleware';

const guestSchema = z.object({ name: nameSchema.optional(), avatar: avatarSchema.optional() }).strict();
const googleSchema = z.object({ credential: z.string().min(20).max(5000) }).strict();

export function authRoutes(deps: {
  db: Db;
  tokens: Tokens;
  users: UserMiddleware;
  manager: RoomManager;
  google: GoogleVerifier | null;
}): Router {
  const { db, tokens, users, manager, google } = deps;
  const router = Router();
  const signInLimit = limiter(120, 10);

  router.post('/auth/guest', signInLimit, async (req, res) => {
    const body = read(guestSchema, req.body);
    const user = await createUser(db, body);
    const out: AuthResponse = { token: await tokens.sign(user.id), user };
    res.status(201).json(out);
  });

  router.post('/auth/google', signInLimit, users.optional, async (req, res) => {
    if (!google) throw new HttpError(503, 'Google sign-in is not configured on this server.');
    const { credential } = read(googleSchema, req.body);
    let identity;
    try {
      identity = await google(credential);
    } catch {
      throw new HttpError(401, 'Google could not confirm that sign-in. Try again.');
    }
    // An existing account wins; otherwise the current guest keeps their history.
    let user = await findByGoogleSub(db, identity.sub);
    if (!user && res.locals.user) user = await linkGoogle(db, res.locals.user.id, identity.sub);
    if (!user) {
      const name = nameSchema.safeParse(identity.name?.slice(0, 20));
      user = await createUser(db, { googleSub: identity.sub, name: name.success ? name.data : undefined });
    }
    const out: AuthResponse = { token: await tokens.sign(user.id), user };
    res.json(out);
  });

  router.get('/me', users.required, (_req, res) => {
    res.json(res.locals.user);
  });

  router.patch('/me', limiter(60, 10), users.required, async (req, res) => {
    const changes = read(profileSchema, req.body);
    const user = await updateUser(db, res.locals.user.id, changes);
    if (!user) throw new HttpError(404, 'Account not found.');
    manager.updateProfile(user);
    res.json(user);
  });

  return router;
}
