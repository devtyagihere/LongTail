import { randomUUID } from 'node:crypto';
import { randomAvatar, randomName, type Avatar, type UserProfile } from '@longtail/shared';
import type { Queryable } from '../db/client';

interface Row {
  id: string;
  name: string;
  avatar: Avatar;
  google_sub: string | null;
}

const toUser = (r: Row): UserProfile => ({ id: r.id, name: r.name, avatar: r.avatar, isGuest: !r.google_sub });

export async function createUser(
  db: Queryable,
  profile: { name?: string; avatar?: Avatar; googleSub?: string } = {},
): Promise<UserProfile> {
  const { rows } = await db.query<Row>(
    `INSERT INTO users (id, name, avatar, google_sub) VALUES ($1, $2, $3::jsonb, $4) RETURNING *`,
    [randomUUID(), profile.name ?? randomName(), JSON.stringify(profile.avatar ?? randomAvatar()), profile.googleSub ?? null],
  );
  return toUser(rows[0]!);
}

export async function getUser(db: Queryable, id: string): Promise<UserProfile | null> {
  const { rows } = await db.query<Row>('UPDATE users SET last_seen_at = now() WHERE id = $1 RETURNING *', [id]);
  return rows[0] ? toUser(rows[0]) : null;
}

export async function findByGoogleSub(db: Queryable, sub: string): Promise<UserProfile | null> {
  const { rows } = await db.query<Row>('SELECT * FROM users WHERE google_sub = $1', [sub]);
  return rows[0] ? toUser(rows[0]) : null;
}

export async function updateUser(
  db: Queryable,
  id: string,
  changes: { name?: string; avatar?: Avatar },
): Promise<UserProfile | null> {
  const { rows } = await db.query<Row>(
    `UPDATE users SET name = COALESCE($2, name), avatar = COALESCE($3::jsonb, avatar) WHERE id = $1 RETURNING *`,
    [id, changes.name ?? null, changes.avatar ? JSON.stringify(changes.avatar) : null],
  );
  return rows[0] ? toUser(rows[0]) : null;
}

/** Attaches a Google identity to a guest, keeping their history. */
export async function linkGoogle(db: Queryable, id: string, sub: string): Promise<UserProfile | null> {
  const { rows } = await db.query<Row>(
    'UPDATE users SET google_sub = $2 WHERE id = $1 AND google_sub IS NULL RETURNING *',
    [id, sub],
  );
  return rows[0] ? toUser(rows[0]) : null;
}
