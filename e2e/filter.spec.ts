import { expect, test } from '@playwright/test';
import { buildFakeBook } from '../test/fixtures/chessly';

test('repertoire filter persists, auto-orients, and drives the out-of-book banner', async ({ page }) => {
  // Start without a deployed book, whatever data/ holds.
  await page.route('**/book.json', route => route.fulfill({ status: 404 }));
  await page.goto('/');
  await page.getByTestId('book-file').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(buildFakeBook())) });
  // Deactivate both White courses: only the Black course remains, so the board turns around.
  await page.getByRole('button', { name: /Courses/ }).click();
  await page.getByRole('dialog', { name: 'Active courses' }).getByRole('button', { name: 'none' }).first().click();
  await expect(page.locator('.cg-wrap.orientation-black')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Courses 1/3' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Courses 1/3' })).toBeVisible();
  await expect(page.locator('.cg-wrap.orientation-black')).toHaveCount(1);
  // White deviates from the Black course's line (3.d3 instead of 3.Bc4).
  await page.getByRole('button', { name: 'Paste' }).click();
  await page.getByRole('textbox').fill('1. e4 e5 2. Nf3 Nc6 3. d3 Nf6');
  await page.getByRole('button', { name: 'Load' }).click();
  await page.keyboard.press('End');
  await expect(page.getByRole('status')).toContainText('3. d3 isn’t covered by Fake Two Knights — the course prepares for Bc4 here.');
  await expect(page.locator('.move.flagged')).toHaveText(/d3/);
  await page.getByRole('button', { name: 'Jump back' }).click();
  await expect(page.locator('.candidates')).toContainText('Inactive courses here: Fake Italian (White) (Bc4); Fake Spanish (White) (Bb5)');
});
