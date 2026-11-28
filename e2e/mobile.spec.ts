import { expect, test } from '@playwright/test';
import { buildFakeBook } from '../test/fixtures/chessly';
import { fakeBackend } from './fakeBackend';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test('on a phone, the course moves sit under the board and the step bar stays in reach', async ({ page }) => {
  await fakeBackend(page, { book: { body: buildFakeBook(), etag: '"m1"' } });
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in with Google' }).click();
  await page.locator('.candidates').waitFor();

  // One header row: secondary actions live behind the menu.
  await expect(page.getByRole('button', { name: 'Paste' })).toBeHidden();
  await page.getByRole('button', { name: 'Menu' }).tap();
  await page.getByRole('button', { name: 'Paste' }).tap();
  await page.getByRole('textbox').fill('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4');
  await page.getByRole('button', { name: 'Load' }).tap();

  // Step back with the bottom bar to a position the courses cover.
  const back = page.getByRole('button', { name: '◀' });
  for (let i = 0; i < 4; i++) await back.tap();
  await expect(page.locator('.toolbar .where')).toHaveText('3. Bc4');

  // The first course move is on screen without scrolling.
  const candidate = page.locator('.candidates .candidate').first();
  await expect(candidate).toBeInViewport();
  const bar = (await page.locator('.toolbar').boundingBox())!;
  expect(bar.y + bar.height).toBeCloseTo(844, -1);

  // The bar stays put while reading further down.
  await page.mouse.wheel(0, 2000);
  await expect(page.locator('.toolbar')).toBeInViewport();
  await page.getByRole('button', { name: '▶' }).tap();
  await expect(page.locator('.toolbar .where')).toHaveText('3... Bc5');

  // Nothing pushes the page wider than the phone.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
