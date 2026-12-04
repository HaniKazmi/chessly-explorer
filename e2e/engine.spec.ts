import { expect, test } from '@playwright/test';
import { buildFakeBook } from '../test/fixtures/chessly';
import { fakeBackend } from './fakeBackend';

test('Stockfish analyses positions the courses don’t cover', async ({ page }) => {
  await fakeBackend(page, { book: { body: buildFakeBook(), etag: '"m1"' } });
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in with Google' }).click();
  await page.locator('.candidates').waitFor();
  const card = page.locator('.card.engine');
  const lines = card.locator('.engine-lines li');

  // Off until switched on; the engine isn't even downloaded until then.
  const engineFiles: string[] = [];
  page.on('request', r => r.url().includes('/engine/') && engineFiles.push(r.url()));
  await expect(card.getByLabel('Stockfish')).not.toBeChecked();
  await expect(lines).toHaveCount(0);

  // At the start the courses have moves: the engine waits to be asked.
  await card.getByLabel('Stockfish').check();
  await expect(card).toContainText('Your courses cover this position.');
  expect(engineFiles).toEqual([]);
  await card.getByRole('button', { name: 'Analyse anyway' }).click();
  await expect(lines).toHaveCount(3, { timeout: 20_000 });

  // Out of book it runs by itself: three lines, scored, with the best drawn on the board.
  await page.getByRole('button', { name: 'Paste' }).click();
  await page.getByRole('textbox').fill('1. d4 d5 2. c4');
  await page.getByRole('button', { name: 'Load' }).click();
  await expect(lines).toHaveCount(3, { timeout: 20_000 });
  await expect(lines.first().locator('.eval')).toHaveText(/^([+−]\d+\.\d|0\.0|#−?\d+)$/);
  await expect(lines.first().locator('.move').first()).toHaveText(/^2\.\.\./);
  await expect(page.locator('.cg-shapes line, .cg-shapes path').first()).toBeAttached();
  await expect(card.locator('.engine-depth')).toHaveText(/^Depth 18 ·/, { timeout: 60_000 });

  // Clicking a move of a line plays the line up to it.
  const second = lines.first().locator('.move').nth(1);
  const [first, next] = [await lines.first().locator('.move').first().textContent(), await second.textContent()];
  await second.click();
  await expect(page.locator('.move-tree .move')).toHaveCount(5);
  await expect(page.locator('.move-tree .move.current')).toContainText(next!.replace(/^\d+\.+/, ''));
  expect(first).toMatch(/^2\.\.\./);

  // The switch is remembered.
  await page.reload();
  await expect(page.locator('.card.engine').getByLabel('Stockfish')).toBeChecked();
  await expect(lines).not.toHaveCount(0, { timeout: 20_000 });
});
