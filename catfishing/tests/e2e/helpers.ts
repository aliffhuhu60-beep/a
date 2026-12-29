import { expect, type Page } from '@playwright/test';

type Store = { getState(): any; setState(p: object): void };
declare global { interface Window { __game: Store; __film: { run(s: number, draw?: boolean): void }; __world: any; __audio: any } }

/** Opens the game with time under the test's control, and fails the test on any page or console error. */
export async function open(page: Page, settings: object = {}) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript((s) => { if (!localStorage['catfishing-settings']) localStorage['catfishing-settings'] = JSON.stringify({ state: { language: 'en', quality: 'low', pace: 'brisk', ...s }, version: 1 }); }, settings);
  await page.goto('/?test=film');
  await expect(page.getByRole('heading', { name: 'Catfishing' })).toBeVisible({ timeout: 45_000 });
  await expect(page.locator('.loading')).toHaveCount(0);
  return errors;
}
/** Moves time in the creek. Drawing is slow in software, so it is left out unless a test looks at the picture. */
export const film = (page: Page, seconds: number, draw = false) => page.evaluate(([s, d]) => window.__film.run(s as number, d as boolean), [seconds, draw] as const);
export const state = <T,>(page: Page, f: (s: any) => T): Promise<T> => page.evaluate(`(${f.toString()})(window.__game.getState())`) as Promise<T>;

export async function addPeople(page: Page, text: string) {
  await page.getByRole('button', { name: 'Start game' }).click();
  await page.getByText('Paste a list').click();
  await page.getByRole('textbox', { name: /Paste names/ }).fill(text);
  await page.getByRole('button', { name: /^Add \d+/ }).click();
}
/** Plays until the next name is on screen. Returns what the screen, the store and the fish say. */
export async function untilReveal(page: Page) {
  for (let i = 0; i < 160 && (await state(page, (s) => s.phase)) === 'hunt'; i++) await film(page, 1);
  await expect(page.getByTestId('winner')).toBeVisible();
  return { shown: await page.getByTestId('winner').getAttribute('data-id'), name: await page.getByTestId('winner').innerText(), ...(await state(page, (s) => ({ pick: s.lastPick.participantId as string, planned: s.plan.winnerId as string, misses: s.session.misses as number, picks: s.session.picks.map((p: any) => p.participantId) as string[], attempts: s.plan.attempts.length as number }))) };
}
