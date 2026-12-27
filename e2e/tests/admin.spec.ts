import { expect, test } from '@playwright/test';
import { newPlayer, submit } from '../helpers';
import { ADMIN_TOKEN } from '../playwright.config';

test('a player report reaches the admin, who accepts the answer and manages questions', async ({ browser }) => {
  const player = await newPlayer(browser, 'Pia');
  await player.page.goto('/practice');
  await player.page.getByRole('button', { name: 'Start practising' }).click();
  await expect(player.page.locator('#answer')).toBeVisible();
  const prompt = (await player.page.locator('h1').first().innerText()).trim();
  const guess = `zz made up ${Date.now() % 100000}`;
  await submit(player.page, guess);
  await expect(player.page.getByText('Not on the list. Try another.')).toBeVisible();
  // Give up, then report the rejected guess.
  await player.page.getByRole('button', { name: 'Show the answers' }).click();
  await player.page.getByRole('button', { name: 'Report' }).click();
  await expect(player.page.getByLabel('Which answer?')).toHaveValue(guess);
  await player.page.getByRole('button', { name: 'Send report' }).click();
  await expect(player.page.getByText('Thanks. A person will look at it.')).toBeVisible();

  const admin = await newPlayer(browser, 'Ada');
  await admin.page.goto('/admin');
  await admin.page.getByLabel('Admin token').fill(ADMIN_TOKEN);
  await admin.page.getByRole('button', { name: 'Open' }).click();
  await admin.page.getByRole('tab', { name: /Reports/ }).click();
  const report = admin.page.getByRole('listitem').filter({ hasText: guess });
  await expect(report).toContainText(prompt);
  await report.getByRole('button', { name: 'Accept this answer' }).click();
  await expect(report).toHaveCount(0);

  // Import a question from CSV (checked first), find it, edit it and delete it.
  const title = `Name an end to end test bird ${Date.now() % 100000}`;
  await admin.page.getByRole('tab', { name: 'Import & export' }).click();
  await admin.page
    .getByLabel('Or paste here')
    .fill(`category,difficulty,prompt,explanation,answer,aliases,tier\noddities,easy,${title},Only for the test.,Robin,,1\noddities,easy,${title},,Wren,,4`);
  await admin.page.getByRole('button', { name: 'Check first' }).click();
  await expect(admin.page.getByText('1 new')).toBeVisible();
  await admin.page.getByRole('button', { name: 'Import 1 question' }).click();
  await expect(admin.page.getByText('Imported: 1 new, 0 updated')).toBeVisible();

  await admin.page.getByRole('tab', { name: 'Questions' }).click();
  await admin.page.getByLabel('Search').fill(title);
  await expect(admin.page.getByText('1 questions · page 1 of 1')).toBeVisible();
  await admin.page.getByRole('button', { name: 'Edit' }).click();
  await admin.page.getByLabel('Prompt').fill(`${title} (edited)`);
  await admin.page.getByRole('button', { name: 'Save changes' }).click();
  await expect(admin.page.getByText(`${title} (edited)`)).toBeVisible();
  await admin.page.getByRole('button', { name: 'Delete' }).click();
  await admin.page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(admin.page.getByText('No matching questions')).toBeVisible();

  for (const p of [player, admin]) {
    expect(p.problems).toEqual([]);
    await p.context.close();
  }
});
