import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SERVER_ROOT } from '../config';
import type { Db } from './client';

export function readSchema(): string {
  return readFileSync(join(SERVER_ROOT, 'db/schema.sql'), 'utf8');
}

export async function migrate(db: Db): Promise<void> {
  await db.exec(readSchema());
}
