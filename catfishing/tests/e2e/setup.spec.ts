import { expect, test } from '@playwright/test';
import { addPeople, film, open, state } from './helpers';

test('adds, edits, pastes and removes people', async ({ page }) => {
  const errors = await open(page);
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.getByRole('button', { name: 'Choose a cat' })).toBeDisabled();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('  Aina  ');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('count')).toHaveText('1 person');
  await page.getByRole('textbox', { name: 'Name of person 1' }).fill('Nur Aina');
  await page.keyboard.press('Enter');
  await page.getByRole('combobox', { name: /Gender of Nur Aina/ }).selectOption('female');
  expect(await state(page, (s) => [s.people[0].name, s.people[0].gender])).toEqual(['Nur Aina', 'female']);
  await page.getByText('Paste a list').click();
  await page.getByRole('textbox', { name: /Paste names/ }).fill('1. Ben, L\n2. Devi (P)\n\n- <b>Zed</b>');
  await page.getByRole('button', { name: 'Add 3 people' }).click();
  expect(await state(page, (s) => s.people.map((p: any) => `${p.name}/${p.gender}`))).toEqual(['Nur Aina/female', 'Ben/male', 'Devi/female', '<b>Zed</b>/unspecified']);
  await page.getByRole('button', { name: 'Remove Ben' }).click();
  await expect(page.getByTestId('count')).toHaveText('3 people');
  await page.getByRole('button', { name: 'Remove everyone' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove everyone' }).click();
  await expect(page.getByText('No one here yet.')).toBeVisible();
  expect(errors).toEqual([]);
});

test('switches between English and Malay everywhere and remembers it', async ({ page }) => {
  await open(page);
  await page.getByText('Bahasa Melayu').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ms');
  await expect(page.getByRole('button', { name: 'Mula bermain' })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Tetapan' }).first().click({ timeout: 45_000 });
  const dialog = page.getByRole('dialog', { name: 'Tetapan' });
  await expect(dialog.getByRole('radio', { name: 'Bahasa Melayu' })).toBeChecked();
  await dialog.getByText('English').click();
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
});

test('starts sound only after a gesture and obeys the volume controls', async ({ page }) => {
  await open(page);
  expect(await page.evaluate(() => window.__audio.state)).toBe('waiting');
  await page.getByRole('button', { name: 'Settings' }).first().click();
  expect(await page.evaluate(() => window.__audio.state)).toBe('running');
  await expect.poll(() => page.evaluate(() => window.__audio.buffers.size)).toBe(14);
  const gain = (k: string) => page.evaluate((k) => window.__audio.bus[k].gain.value, k), master = () => page.evaluate(() => window.__audio.master.gain.value);
  await page.getByRole('slider', { name: 'Music volume' }).fill('0');
  await expect.poll(() => gain('music')).toBeLessThan(0.01);
  await page.getByRole('button', { name: 'Mute ambience' }).click();
  await expect.poll(() => gain('ambience')).toBeLessThan(0.01);
  await expect.poll(() => gain('effects')).toBeGreaterThan(0.3);
  await page.getByRole('switch', { name: 'Mute everything' }).check();
  await expect.poll(master).toBeLessThan(0.01);
});

test('a failed download offers a retry that works', async ({ page }) => {
  let block = true;
  await page.route('**/koi.glb', (r) => (block ? r.abort() : r.continue()));
  await page.goto('/?test=film');
  await expect(page.getByRole('alert')).toContainText('The creek could not be loaded', { timeout: 45_000 });
  block = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('button', { name: 'Start game' })).toBeVisible({ timeout: 45_000 });
});

for (const quality of ['medium', 'high']) test(`draws the creek on ${quality}`, async ({ page }) => {
  const errors = await open(page, { quality });
  await film(page, 0.5, true);
  expect(await page.evaluate(() => { const c = document.querySelector('canvas')!, t = document.createElement('canvas'); t.width = t.height = 16; const x = t.getContext('2d')!; x.drawImage(c, 0, 0, 16, 16); return new Set(x.getImageData(0, 0, 16, 16).data).size; })).toBeGreaterThan(40);
  expect(errors).toEqual([]);
});

// Seen on a tablet: one invalid pixel, spread by bloom, turned the whole picture white.
for (const [where, chunk] of [['a material', 'tonemapping_fragment'], ['the picture', 'colorspace_fragment']]) test(`an invalid pixel in ${where} does not wash out the screen`, async ({ page }) => {
  await open(page, { quality: 'medium' });
  const brightness = () => page.evaluate(() => { const c = document.querySelector('canvas')!, t = document.createElement('canvas'); t.width = t.height = 16; const x = t.getContext('2d')!; x.drawImage(c, 0, 0, 16, 16); const d = x.getImageData(0, 0, 16, 16).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; return s / 768; });
  await film(page, 0.1, true);
  const before = await brightness();
  await page.evaluate((chunk) => window.__world.scene.traverse((o: any) => {
    if (o.name !== 'water') return;
    const at = `#include <${chunk}>`;
    // Written after the material's own check when the chunk is the later one, so bloom has to catch it.
    o.material.fragmentShader = o.material.fragmentShader.replace(at, `${at === '#include <tonemapping_fragment>' ? '' : at}\nif (int(gl_FragCoord.x) % 40 == 0 && int(gl_FragCoord.y) % 40 == 0) gl_FragColor = vec4(vec3(1.0 / (uTime * 0.0)), 1.0);\n${at === '#include <tonemapping_fragment>' ? at : ''}`);
    o.material.needsUpdate = true;
  }), chunk);
  await film(page, 0.1, true);
  expect(Math.abs((await brightness()) - before)).toBeLessThan(12);
});

test('fits the screen on every step @layout', async ({ page }) => {
  {
    await open(page);
    const fits = async (what: string) => {
      await film(page, 0.2);
      const bad = await page.evaluate(() => [...document.querySelectorAll('button, .panel, h1, h2, input:not([type=radio]):not([type=checkbox]), select')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1); }).map((e) => e.outerHTML.slice(0, 90)));
      expect(bad, what).toEqual([]);
      const small = await page.evaluate(() => [...document.querySelectorAll('button')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height < 43.5; }).map((e) => e.textContent));
      expect(small, `${what}: touch targets`).toEqual([]);
    };
    await fits('menu');
    await addPeople(page, 'Muhammad Aliff Danial bin Abdul Rahman, L\nBen\nSiti Nurhaliza\nChong Wei');
    await page.getByText('Make groups').click();
    await fits('setup');
    await page.getByRole('button', { name: 'Choose a cat' }).click();
    await fits('cats');
    await page.getByRole('button', { name: /Go fishing/ }).click();
    await fits('game');
    await page.getByRole('button', { name: 'Show all groups' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Show groups' }).click();
    await expect(page.locator('.group').first()).toBeVisible();
    await page.getByRole('button', { name: 'Edit groups' }).click();
    await fits('groups');
    await page.getByRole('button', { name: 'Final results' }).click();
    await expect(page.getByTestId('record').or(page.getByText('Nobody was picked'))).toBeVisible();
    await fits('results');
  }
});
