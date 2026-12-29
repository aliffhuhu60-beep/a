import { expect, test } from '@playwright/test';
import { addPeople, film, open, state, untilReveal } from './helpers';

const FOUR = 'Aina, F\nBen, M\nChong Wei\nDevi, F';

for (const cat of ['Oyen', 'Hitam', 'Puteh']) {
  test(`${cat} hunts, misses once, then catches the person on the fish`, async ({ page }) => {
    const errors = await open(page);
    await addPeople(page, FOUR);
    await page.getByRole('button', { name: 'Choose a cat' }).click();
    await page.locator('.cat-card', { hasText: cat }).click();
    await page.getByRole('button', { name: `Go fishing with ${cat}` }).click();
    // One certain miss before the catch, whatever the dice said. The winner is left as drawn.
    await page.evaluate(() => {
      const s = window.__game.getState(), other = s.session.people.find((p: any) => p.id !== s.plan.winnerId).id;
      window.__game.setState({ plan: { ...s.plan, attempts: [{ participantId: other, outcome: 'miss' }, { participantId: s.plan.winnerId, outcome: 'catch' }] } });
    });
    let sawMiss = false;
    for (let i = 0; i < 70 && !sawMiss; i++) { await film(page, 0.5); sawMiss = await state(page, (s) => s.session.misses === 1); }
    expect(sawMiss).toBe(true);
    expect(await state(page, (s) => s.session.picks.length)).toBe(0);
    await expect(page.getByTestId('winner')).toHaveCount(0);
    const r = await untilReveal(page);
    expect(r).toMatchObject({ misses: 1, attempts: 2 });
    expect(r.shown).toBe(r.planned);
    expect(r.pick).toBe(r.planned);
    expect(r.picks).toEqual([r.planned]);
    expect(errors).toEqual([]);
  });
}

test('picks everyone once with no repeats, then exports the record', async ({ page }) => {
  const errors = await open(page);
  await addPeople(page, 'Aina\nBen\nAina');
  await page.getByRole('button', { name: 'Choose a cat' }).click();
  await page.getByRole('button', { name: /Go fishing/ }).click();
  const names: string[] = [];
  for (let i = 0; i < 3; i++) { names.push((await untilReveal(page)).name); await page.getByRole('button', { name: i < 2 ? 'Continue' : 'See the results' }).click(); }
  expect([...names].sort()).toEqual(['Aina (1)', 'Aina (2)', 'Ben']);
  await film(page, 0.3);
  await expect(page.getByTestId('record').getByRole('listitem')).toHaveCount(3);
  await page.getByRole('button', { name: 'Copy' }).click();
  await expect(page.getByText('Copied to the clipboard')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(['Catfishing: catch record', ...names.map((n, i) => `${i + 1}. ${n}`)].join('\n'));
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export' }).click();
  expect((await file).suggestedFilename()).toMatch(/^catfishing-picks-\d{4}-\d\d-\d\d\.csv$/);
  await page.getByRole('button', { name: 'Play again' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Play again' }).click();
  await expect(page.getByTestId('progress')).toHaveText('0 of 3 picked');
  expect(errors).toEqual([]);
});

test('pauses with Escape, holds time, resumes and leaves', async ({ page }) => {
  await open(page);
  await addPeople(page, FOUR);
  await page.getByRole('button', { name: 'Choose a cat' }).click();
  await page.getByRole('button', { name: /Go fishing/ }).click();
  await film(page, 1.5);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  const at = () => page.evaluate(() => [window.__game.getState().beat, ...[...window.__world.school.fish.values()].map((f: any) => f.pos.x)]);
  const before = await at();
  await film(page, 4);
  expect(await at()).toEqual(before);
  await page.getByRole('dialog').getByRole('button', { name: 'Settings' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await page.getByRole('button', { name: 'Resume' }).click();
  await film(page, 2);
  expect(await at()).not.toEqual(before);
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('button', { name: 'Back to menu' }).click();
  await page.getByRole('button', { name: 'Leave' }).click();
  await expect(page.getByRole('button', { name: 'Start game' })).toBeVisible();
});
