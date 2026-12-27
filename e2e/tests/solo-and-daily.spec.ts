import { expect, test } from '@playwright/test';
import { answerBox, answerFor, newPlayer, promptFor, reopen, submit } from '../helpers';

test('the daily challenge: one attempt, resumable, ranked', async ({ browser }) => {
  const dee = await newPlayer(browser, 'Daisy');
  await dee.page.goto('/daily');
  await dee.page.getByRole('button', { name: 'Start today’s challenge' }).click();

  for (let round = 1; round <= 7; round++) {
    if (round === 3) await reopen(dee, '/daily'); // a reload mid-run resumes at the same round
    const prompt = await promptFor(dee.page, round, 7);
    await submit(dee.page, answerFor(prompt));
    await dee.page.getByRole('button', { name: round === 7 ? 'See results' : 'Next round' }).click();
  }

  await expect(dee.page.getByText(/Rank \d+ of \d+/)).toBeVisible();

  await dee.page.goto('/daily');
  const total = dee.page.locator('p', { hasText: 'points today' });
  await expect(total).toBeVisible();
  // The figure on this screen is static, unlike the counting one on the results.
  const score = (await total.innerText()).match(/\d+/)![0];
  await expect(dee.page.getByRole('button', { name: 'Start today’s challenge' })).toHaveCount(0);

  await dee.page.goto('/leaderboard?board=daily');
  await expect(dee.page.getByRole('listitem').filter({ hasText: 'Daisy' })).toContainText(score);
  await dee.page.goto('/stats');
  await expect(dee.page.getByText('Where your answers land')).toBeVisible();
  expect(dee.problems).toEqual([]);
  await dee.context.close();
});

test('custom solo game, then practice with no clock', async ({ browser }) => {
  const sam = await newPlayer(browser, 'Sam');
  await sam.page.goto('/custom');
  await sam.page.getByRole('button', { name: 'Geography' }).click();
  for (let i = 0; i < 4; i++) await sam.page.getByRole('button', { name: 'Less: Rounds' }).click();
  await sam.page.getByRole('button', { name: 'Play solo' }).click();
  for (let round = 1; round <= 3; round++) {
    await expect(sam.page.getByText(`Round ${round}/3`)).toBeVisible();
    await expect(answerBox(sam.page)).toBeVisible();
    await expect(sam.page.getByText('Geography').first()).toBeVisible();
    await submit(sam.page, answerFor((await sam.page.locator('h1').first().innerText()).trim()));
    await sam.page.getByRole('button', { name: round === 3 ? 'See results' : 'Next round' }).click();
  }
  await expect(sam.page.getByText('Round by round')).toBeVisible();

  await sam.page.goto('/practice');
  await sam.page.getByRole('button', { name: 'Start practising' }).click();
  await expect(sam.page.getByText('No clock. Take your time.')).toBeVisible();
  await expect(answerBox(sam.page)).toBeVisible();
  const prompt = (await sam.page.locator('h1').first().innerText()).trim();
  await submit(sam.page, answerFor(prompt, 'common'));
  await expect(sam.page.getByText('Every accepted answer')).toBeVisible();
  await sam.page.getByRole('button', { name: 'Finish', exact: true }).click();
  await expect(sam.page.getByRole('heading', { name: 'Session over' })).toBeVisible();
  expect(sam.problems).toEqual([]);
  await sam.context.close();
});
