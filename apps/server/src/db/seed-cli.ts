/**
 * Loads data/questions/*.json into the database: `npm run seed`.
 * Refreshes core questions that nobody has edited; admin changes are kept.
 */
import { loadConfig, loadEnvFiles } from '../config';
import { checkBank, readBankFiles } from '../questions/files';
import { countAll, seedCore } from '../repositories/questions';
import { openDb } from './client';
import { migrate } from './migrate';

loadEnvFiles();
const config = loadConfig();
const { questions, errors } = readBankFiles(config.questionsDir);
const problems = [...errors, ...checkBank(questions)];
if (problems.length > 0) {
  console.error(`Fix the question bank first:\n${problems.slice(0, 20).join('\n')}`);
  process.exit(1);
}
const db = await openDb(config);
await migrate(db);
const result = await seedCore(db, questions, { overwrite: true });
console.log(`Seeded ${db.kind}: ${result.inserted} added, ${result.updated} refreshed, ${await countAll(db)} in total.`);
await db.close();
