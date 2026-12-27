import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

interface BankQuestion {
  prompt: string;
  tiers: Record<string, string[]>;
}

const bankDir = join(__dirname, '../data/questions');
const bank = new Map<string, BankQuestion>(
  readdirSync(bankDir).flatMap((file) =>
    (JSON.parse(readFileSync(join(bankDir, file), 'utf8')).questions as BankQuestion[]).map((q) => [q.prompt, q] as const),
  ),
);

/** An accepted answer for a prompt, from its rarest or its most common tier. */
export function answerFor(prompt: string, which: 'rare' | 'common' = 'rare'): string {
  const question = bank.get(prompt);
  if (!question) throw new Error(`Not a core question: ${prompt}`);
  const tiers = Object.keys(question.tiers).sort();
  const tier = which === 'rare' ? tiers.at(-1)! : tiers[0]!;
  return question.tiers[tier]![0]!.split('|')[0]!;
}

export interface Player {
  name: string;
  context: BrowserContext;
  page: Page;
  problems: string[];
}

function watch(page: Page, problems: string[]) {
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console: ${message.text()}`);
  });
}

/** A separate browser profile, so a separate guest account. */
export async function newPlayer(browser: Browser, name: string): Promise<Player> {
  const context = await browser.newContext();
  const page = await context.newPage();
  const problems: string[] = [];
  watch(page, problems);
  await page.goto('/profile');
  await page.getByLabel('Display name').fill(name);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('link', { name: `Profile: ${name}` })).toBeVisible();
  return { name, context, page, problems };
}

/** Closes the tab and opens the same address again, as after a crash. */
export async function reopen(player: Player, url: string): Promise<void> {
  await player.page.close();
  player.page = await player.context.newPage();
  watch(player.page, player.problems);
  await player.page.goto(url);
}

export const answerBox = (page: Page) => page.locator('#answer');

/** Waits for the given round and returns its prompt. */
export async function promptFor(page: Page, round: number, total: number, timeout?: number): Promise<string> {
  await expect(page.getByText(`Round ${round}/${total}`)).toBeVisible({ timeout });
  await expect(answerBox(page)).toBeVisible();
  return (await page.locator('h1').first().innerText()).trim();
}

export async function submit(page: Page, text: string): Promise<void> {
  await answerBox(page).fill(text);
  await answerBox(page).press('Enter');
}
