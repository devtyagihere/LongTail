import { expect, test, type Page } from '@playwright/test';
import { answerFor, newPlayer, promptFor, reopen, submit, type Player } from '../helpers';

/** The results table of a reveal, as plain rows. */
const revealRows = async (page: Page) =>
  (await page.locator('table tbody tr').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').replace(/ ?\(you\)/g, '')).sort();

test('three players share one game from lobby to rematch', async ({ browser }) => {
  const host = await newPlayer(browser, 'Hana');
  const mo = await newPlayer(browser, 'Mo');
  const raj = await newPlayer(browser, 'Raj');
  const everyone = () => [host, mo, raj];

  // Host makes a room; one friend types the code, the other follows the invite link.
  await host.page.goto('/');
  await host.page.getByRole('button', { name: 'Create room' }).click();
  await host.page.waitForURL(/\/room\/[A-Z]{4}$/);
  const code = host.page.url().slice(-4);

  await mo.page.goto('/');
  await mo.page.getByLabel('Room code').fill(code.toLowerCase());
  await mo.page.getByRole('button', { name: 'Join' }).click();
  await raj.page.goto(`/room/${code}`);
  for (const p of everyone()) await expect(p.page.getByText('3/8')).toBeVisible();

  // Only the host can change the rules; everyone sees the change.
  await expect(mo.page.getByRole('button', { name: 'Start game' })).toHaveCount(0);
  await expect(mo.page.getByRole('button', { name: 'Less: Rounds' })).toBeDisabled();
  for (let i = 0; i < 4; i++) await host.page.getByRole('button', { name: 'Less: Rounds' }).click();
  await expect(raj.page.getByRole('group', { name: 'Rounds', exact: true }).locator('output')).toHaveText('3');
  await host.page.getByRole('button', { name: 'Start game' }).click();

  for (let round = 1; round <= 3; round++) {
    const prompts = await Promise.all(everyone().map((p) => promptFor(p.page, round, 3)));
    expect(new Set(prompts).size, 'everyone sees the same prompt').toBe(1);
    const rare = answerFor(prompts[0]!, 'rare');
    const common = answerFor(prompts[0]!, 'common');

    await submit(host.page, rare);
    // Others see that Hana has answered, but not what.
    await expect(mo.page.getByRole('list', { name: 'Players' }).getByText('locked ✓')).toBeVisible();
    // Exact match: answers can be as short as one letter.
    await expect(mo.page.getByText(rare, { exact: true })).toHaveCount(0);

    if (round === 2) {
      // Raj's tab dies mid-round and is reopened.
      await reopen(raj, `/room/${code}`);
      await expect(raj.page.getByText('Round 2/3')).toBeVisible();
    }

    await submit(mo.page, rare); // same as Hana: a Clash
    await submit(raj.page, 'definitely not an answer');
    await expect(raj.page.getByText('Not on the list. Try another.')).toBeVisible();
    await submit(raj.page, common);

    for (const p of everyone()) await expect(p.page.getByText('Every accepted answer')).toBeVisible();
    const tables = await Promise.all(everyone().map((p) => revealRows(p.page)));
    expect(tables[1]).toEqual(tables[0]);
    expect(tables[2]).toEqual(tables[0]);
    expect(tables[0]!.filter((row) => /clash/i.test(row))).toHaveLength(2);

    await mo.page.getByRole('button', { name: 'I\'m ready' }).click();
    await expect(host.page.getByText('1/3 ready')).toBeVisible();
    await host.page.getByRole('button', { name: round === 3 ? 'Show results' : 'Next round' }).click();
  }

  for (const p of everyone()) await expect(p.page.getByText('Final standings')).toBeVisible();
  const standings = () =>
    Promise.all(everyone().map(async (p) => (await p.page.locator('ol').first().innerText()).replace(/\s+/g, ' ')));
  // Scores count up on arrival, so compare once the numbers have settled.
  await expect.poll(async () => new Set(await standings()).size, { message: 'identical standings on every screen' }).toBe(1);
  // Hana answered first with the rarest answer every round, so cannot be behind Raj.
  const table = (await standings())[0]!;
  expect(table.indexOf('Hana')).toBeLessThan(table.indexOf('Raj'));

  const headline = async (p: Player) => (await p.page.locator('h1').first().innerText()).trim();
  const titles = await Promise.all(everyone().map(headline));
  expect(titles.filter((t) => t.startsWith('You')).length, 'exactly the winners are told they won').toBeGreaterThan(0);

  // Play again without making a new room.
  await host.page.getByRole('button', { name: 'Play again' }).click();
  for (const p of everyone()) {
    await expect(p.page.getByRole('heading', { name: `Room code ${code.split('').join(' ')}` })).toBeVisible();
    await expect(p.page.getByText('1W')).toBeVisible();
  }

  // The host removes a player, then leaves; the room passes on.
  await host.page.getByRole('button', { name: 'Remove Raj' }).click();
  await expect(raj.page.getByText('The host removed you from this room.')).toBeVisible();
  await host.page.getByRole('button', { name: 'Leave room' }).click();
  await expect(mo.page.getByRole('button', { name: 'Start game' })).toBeVisible();

  // Each player's history records the match.
  await mo.page.goto('/history');
  await expect(mo.page.getByText('Private room')).toBeVisible();

  for (const p of everyone()) {
    expect(p.problems, `${p.name} browser errors`).toEqual([]);
    await p.context.close();
  }
});

test('quick play puts two strangers in one game that starts itself', async ({ browser }) => {
  const a = await newPlayer(browser, 'Quin');
  const b = await newPlayer(browser, 'Sol');
  for (const p of [a, b]) await p.page.goto('/quick');

  await a.page.getByRole('button', { name: 'Find a game' }).first().click();
  await a.page.waitForURL(/\/room\//);
  await expect(a.page.getByText('Starts when a second player joins')).toBeVisible();
  await b.page.getByRole('button', { name: 'Find a game' }).first().click();
  await b.page.waitForURL(/\/room\//);
  expect(b.page.url()).toBe(a.page.url());
  await expect(a.page.getByText('Game starts in')).toBeVisible();

  // A public lobby waits 15 seconds, then counts down, before the first prompt.
  const prompts = await Promise.all([a, b].map((p) => promptFor(p.page, 1, 7, 30_000)));
  expect(prompts[1]).toBe(prompts[0]);
  await submit(a.page, answerFor(prompts[0]!));
  await submit(b.page, answerFor(prompts[0]!, 'common'));
  for (const p of [a, b]) await expect(p.page.getByText('Every accepted answer')).toBeVisible();

  for (const p of [a, b]) {
    await p.page.getByRole('button', { name: 'Leave room' }).click();
    await p.page.getByRole('dialog').getByRole('button', { name: 'Leave room' }).click().catch(() => {});
    expect(p.problems).toEqual([]);
    await p.context.close();
  }
});

test('fuse passes the turn and crowns the last player standing', async ({ browser }) => {
  const a = await newPlayer(browser, 'Ivy');
  const b = await newPlayer(browser, 'Ned');
  await a.page.goto('/');
  await a.page.getByRole('button', { name: 'Create room' }).click();
  await a.page.waitForURL(/\/room\//);
  await b.page.goto(a.page.url());
  await expect(a.page.getByText('2/8')).toBeVisible();
  await a.page.getByRole('radio', { name: 'Fuse' }).click();
  await a.page.getByRole('button', { name: 'Less: Lives' }).click();
  await a.page.getByRole('button', { name: 'Start game' }).click();

  // Whoever has the fuse answers once; then the other sits on it until it blows.
  await expect(a.page.getByText(/has the fuse|Your turn/)).toBeVisible();
  const aFirst = await a.page.getByText('Your turn. Pass it on!').isVisible();
  const [first, second] = aFirst ? [a, b] : [b, a];
  const prompt = (await first.page.locator('h1').first().innerText()).trim();
  await expect(second.page.locator('h1').first()).toHaveText(prompt);
  await expect(second.page.locator('#answer')).toHaveCount(0);

  await submit(first.page, answerFor(prompt, 'common'));
  await expect(second.page.getByText('Your turn. Pass it on!')).toBeVisible();
  await expect(first.page.getByText('Said so far (1)')).toBeVisible();

  await expect(first.page.getByRole('heading', { name: 'You win' })).toBeVisible({ timeout: 45_000 });
  await expect(second.page.getByRole('heading', { name: `${first.name} wins` })).toBeVisible();

  for (const p of [a, b]) {
    expect(p.problems).toEqual([]);
    await p.context.close();
  }
});
