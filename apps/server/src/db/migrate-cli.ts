/** Creates or updates the tables: `npm run db:migrate`. */
import { loadConfig, loadEnvFiles } from '../config';
import { openDb } from './client';
import { migrate } from './migrate';

loadEnvFiles();
const db = await openDb(loadConfig());
await migrate(db);
console.log(`Schema is up to date (${db.kind}).`);
await db.close();
