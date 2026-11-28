import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { buildFakeBook } from '../test/fixtures/chessly';
import { fakeBackend } from './fakeBackend';

test('saves, restores, loads and exports analyses', async ({ page }) => {
  await fakeBackend(page, { book: { body: buildFakeBook(), etag: '"m1"' } });
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in with Google' }).click();
  await page.locator('.candidates').waitFor();

  // A line with a variation, looked at partway through.
  await page.getByRole('button', { name: 'Paste' }).click();
  await page.getByRole('textbox').fill('1. e4 e5 2. Nf3 Nc6 (2... Nf6) 3. Bc4');
  await page.getByRole('button', { name: 'Load' }).click();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.move.current')).toHaveText('Nc6');

  // The board survives a reload without saving anything.
  await page.reload();
  await expect(page.locator('.move.current')).toHaveText('Nc6');
  await expect(page.locator('.move')).toHaveText(['1. e4', 'e5', '2. Nf3', 'Nc6', '2... Nf6', '3. Bc4']);

  // Save it under a name.
  await page.getByRole('button', { name: 'Saved' }).click();
  const dialog = page.getByRole('dialog', { name: 'Saved analyses' });
  await expect(dialog.getByLabel('Name')).toHaveValue('1. e4 e5 2. Nf3 Nc6 3. Bc4');
  await dialog.getByLabel('Name').fill('Italian prep');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog.locator('.saved-list li')).toHaveCount(1);
  await expect(dialog.locator('.saved-list')).toContainText('Italian prep');

  // PGN export keeps the variation.
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download PGN' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Italian_prep.pgn');
  expect(readFileSync(await file.path(), 'utf8')).toContain('2. Nf3 Nc6 ( 2... Nf6 ) 3. Bc4');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('.analysis-name')).toHaveText('Italian prep');

  // A change is flagged, and starting over asks before discarding it.
  await page.locator('.candidates').getByRole('button', { name: 'Bc4' }).first().click();
  await page.keyboard.press('End');
  await page.locator('.candidates').getByRole('button', { name: 'Bc5' }).click();
  await expect(page.locator('.analysis-name')).toContainText('unsaved changes');
  page.once('dialog', d => d.dismiss());
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await expect(page.locator('.move', { hasText: 'Bc5' })).toBeVisible();
  page.once('dialog', d => d.accept());
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await expect(page.locator('.move')).toHaveCount(0);

  // Loading brings back the saved version, opened where it was saved.
  await page.getByRole('button', { name: 'Saved' }).click();
  await dialog.getByRole('button', { name: /^Italian prep/ }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.move.current')).toHaveText('Nc6');
  await expect(page.locator('.move', { hasText: 'Bc5' })).toHaveCount(0);

  // Deleting it unlinks the board from it.
  await page.getByRole('button', { name: 'Saved' }).click();
  page.once('dialog', d => d.accept());
  await dialog.getByRole('button', { name: 'Delete Italian prep' }).click();
  await expect(dialog.getByText('Nothing saved yet')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('.analysis-name')).toHaveCount(0);
});
