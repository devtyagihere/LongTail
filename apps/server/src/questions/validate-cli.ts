/** Checks the JSON question bank: `npm run validate:questions`. */
import { loadConfig, loadEnvFiles } from '../config';
import { checkBank, readBankFiles } from './files';

loadEnvFiles();
const { questionsDir } = loadConfig({ ...process.env, NODE_ENV: 'development' });
const { questions, errors } = readBankFiles(questionsDir);
const problems = [...errors, ...checkBank(questions)];

const count = (key: 'category' | 'difficulty') =>
  questions.reduce<Record<string, number>>((acc, q) => ((acc[q[key]] = (acc[q[key]] ?? 0) + 1), acc), {});
console.log(`Questions: ${questions.length}`);
console.log('By category:', count('category'));
console.log('By difficulty:', count('difficulty'));
console.log(`Listed answers: ${questions.reduce((n, q) => n + q.answers.length, 0)}`);
if (problems.length > 0) {
  console.error(`\n${problems.length} problem(s):\n${problems.slice(0, 50).join('\n')}`);
  process.exit(1);
}
console.log('No problems found.');
