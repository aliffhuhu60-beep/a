import { expect, test } from '@playwright/test';
import { addPeople, film, open, state, untilReveal } from './helpers';

const TEN = 'Aina, F\nBen, M\nChong Wei, M\nDevi, F\nElla, F\nFarid, M\nGrace\nHana, F\nIskandar, M\nJun';
const line = (page: any) => state(page, (s) => s.session.groups.map((g: any) => g.memberIds));

test('makes three balanced, uneven groups, then edits and shuffles them', async ({ page }) => {
  const errors = await open(page);
  await addPeople(page, TEN);
  await page.getByText('Make groups').click();
  await page.getByRole('textbox', { name: 'Number of groups' }).fill('3');
  await expect(page.getByTestId('sizes')).toHaveText('10 people in 3 groups of 4 or 3');
  await page.getByRole('switch', { name: /Balance genders/ }).check();
  await page.getByRole('switch', { name: /Avoid earlier/ }).check();
  await page.getByRole('button', { name: 'Choose a cat' }).click();
  await page.getByRole('button', { name: /Go fishing/ }).click();
  const r = await untilReveal(page);
  expect(r.shown).toBe(r.planned);
  await expect(page.locator('.reveal')).toContainText(/Joins Group [123]/);
  await page.getByRole('button', { name: 'Show all groups now' }).click();
  await film(page, 0.3);
  await expect(page.getByRole('heading', { name: 'The groups' })).toBeVisible();
  const groups = await state(page, (s) => s.session.groups.map((g: any) => g.memberIds.map((id: string) => s.session.people.find((p: any) => p.id === id).gender)));
  expect(groups.map((g: string[]) => g.length).sort()).toEqual([3, 3, 4]);
  for (const k of ['male', 'female']) { const n = groups.map((g: string[]) => g.filter((x) => x === k).length); expect(Math.max(...n) - Math.min(...n)).toBeLessThanOrEqual(1); }
  // edit: move one person and rename a group
  await page.getByRole('button', { name: 'Edit groups' }).click();
  const first = page.locator('.group').first(), who = await first.locator('li').first().getAttribute('data-id');
  await first.getByRole('combobox').first().selectOption({ label: 'Group 2' });
  await expect(page.locator('.group').nth(1).locator(`[data-id="${who}"]`)).toBeVisible();
  await page.getByRole('textbox', { name: 'Name of Group 1' }).fill('Otters');
  await page.getByRole('button', { name: 'Done editing' }).click();
  await expect(page.getByRole('heading', { name: 'Otters' })).toBeVisible();
  // shuffle asks first; cancelling changes nothing
  const kept = await line(page);
  await page.getByRole('button', { name: 'Shuffle again' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  expect(await line(page)).toEqual(kept);
  await page.getByRole('button', { name: 'Shuffle again' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Shuffle', exact: true }).click();
  await expect(page.getByText('New groups drawn')).toBeVisible();
  const after = (await line(page)) as string[][];
  expect(after).not.toEqual(kept);
  expect(new Set(after.flat()).size).toBe(10);
  await page.getByRole('button', { name: 'Copy' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Otters (');
  await page.getByRole('button', { name: 'Final results' }).click();
  await expect(page.getByRole('heading', { name: 'Final results' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('makes equal groups by size and keeps them after a reload', async ({ page }) => {
  await open(page);
  await addPeople(page, 'A1\nB2\nC3\nD4\nE5\nF6');
  await page.getByText('Make groups').click();
  await page.getByText('People per group').click();
  await page.getByRole('textbox', { name: 'People per group' }).fill('2');
  await expect(page.getByTestId('sizes')).toHaveText('6 people in 3 groups of 2');
  await page.getByRole('button', { name: 'Choose a cat' }).click();
  await page.getByRole('button', { name: /Go fishing/ }).click();
  await page.getByRole('button', { name: 'Show all groups' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Show groups' }).click();
  await film(page, 0.3);
  await expect(page.locator('.group')).toHaveCount(3);
  const before = await line(page);
  await page.reload();
  await page.getByRole('button', { name: 'Last results' }).click({ timeout: 45_000 });
  expect(await line(page)).toEqual(before);
});
