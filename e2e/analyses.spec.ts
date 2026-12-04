import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { buildFakeBook } from '../test/fixtures/chessly';
import { fakeBackend } from './fakeBackend';

async function paste(page: Page, pgn: string) {
  await page.getByRole('button', { name: 'Paste' }).click();
  await page.getByRole('textbox').fill(pgn);
  await page.getByRole('button', { name: 'Load' }).click();
}

test('analyses open in tabs that save themselves and swap freely', async ({ page }) => {
  await fakeBackend(page, { book: { body: buildFakeBook(), etag: '"m1"' } });
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in with Google' }).click();
  await page.locator('.candidates').waitFor();
  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveText(['Starting position']);

  // A pasted line takes over the blank first tab, looked at partway through.
  await paste(page, '1. e4 e5 2. Nf3 Nc6 (2... Nf6) 3. Bc4 Bc5');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.move.current')).toHaveText('Nc6');
  // Named after the course and chapter it follows, with the study and moves on hover.
  await expect(tabs).toHaveText(['Fake Italian › Main Line']);
  await expect(tabs.first()).toHaveAttribute('title', 'Fake Italian (White) › Main Line › Giuoco Fake\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5');

  // Another line opens beside it rather than over it. Out of the book, it goes by its moves.
  await paste(page, '1. d4 d5');
  await expect(tabs).toHaveText(['Fake Italian › Main Line', '1. d4 d5']);
  await expect(page.getByRole('tab', { selected: true })).toHaveText('1. d4 d5');

  // Swapping back finds the first where it was left, variation and all.
  await tabs.first().click();
  await expect(page.locator('.move.current')).toHaveText('Nc6');
  await expect(page.locator('.move')).toHaveText(['1. e4', 'e5', '2. Nf3', 'Nc6', '2... Nf6', '3. Bc4', 'Bc5']);
  await page.keyboard.press('End');
  await tabs.nth(1).click();
  await expect(page.locator('.move')).toHaveText([/^1\. d4/, /^d5/]);

  // Everything survives a reload without saving anything.
  await page.reload();
  await expect(tabs).toHaveText(['Fake Italian › Main Line', '1. d4 d5']);
  await expect(page.getByRole('tab', { selected: true })).toHaveText('1. d4 d5');
  await tabs.first().click();
  await expect(page.locator('.move.current')).toHaveText('Bc5');

  // Renaming, and PGN export keeping the variation.
  await page.getByRole('button', { name: 'Analyses' }).click();
  const dialog = page.getByRole('dialog', { name: 'Analyses' });
  await dialog.getByLabel('Name').fill('Italian prep');
  await expect(tabs.first()).toHaveText('Italian prep');
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download PGN' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Italian_prep.pgn');
  expect(readFileSync(await file.path(), 'utf8')).toContain('2. Nf3 Nc6 ( 2... Nf6 ) 3. Bc4 Bc5');
  await dialog.getByRole('button', { name: 'Close' }).click();

  // A closed tab is kept, and reopens where it was left.
  await page.getByRole('button', { name: 'Close Italian prep' }).click();
  await expect(tabs).toHaveText(['1. d4 d5']);
  await page.getByRole('button', { name: 'Analyses' }).click();
  await expect(dialog.locator('.saved-name')).toHaveText(['Italian prep', '1. d4 d5']);
  await dialog.getByRole('button', { name: /^Italian prep/ }).click();
  await expect(dialog).toHaveCount(0);
  await expect(tabs).toHaveText(['1. d4 d5', 'Italian prep']);
  await expect(page.locator('.move.current')).toHaveText('Bc5');

  // A new tab with nothing in it is forgotten when closed.
  await page.getByRole('button', { name: 'New analysis' }).click();
  await expect(tabs).toHaveCount(3);
  await expect(page.locator('.move')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close Starting position' }).click();
  await expect(tabs).toHaveCount(2);

  // Deleting an analysis closes its tab too.
  await page.getByRole('button', { name: 'Analyses' }).click();
  await expect(dialog.locator('.saved-name')).toHaveText(['Italian prep', '1. d4 d5']);
  page.once('dialog', d => d.accept());
  await dialog.getByRole('button', { name: 'Delete Italian prep' }).click();
  await expect(dialog.locator('.saved-name')).toHaveText(['1. d4 d5']);
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(tabs).toHaveText(['1. d4 d5']);
});

test('the board from before tabs becomes the first tab', async ({ page }) => {
  await fakeBackend(page, { book: { body: buildFakeBook(), etag: '"m1"' } });
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in with Google' }).click();
  await page.locator('.candidates').waitFor();
  await paste(page, '1. e4 c5');
  // Rewrite what is stored into the shape the app kept before tabs.
  await page.evaluate(() => {
    const tabs = JSON.parse(localStorage.getItem('chessly-explorer:tabs')!);
    localStorage.removeItem('chessly-explorer:tabs');
    return new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('chessly-explorer-analyses');
      req.onsuccess = () => {
        const tx = req.result.transaction('analyses', 'readwrite');
        const get = tx.objectStore('analyses').get(tabs.active);
        get.onsuccess = () => {
          const { tree, current, orientation } = get.result;
          localStorage.setItem('chessly-explorer:workingAnalysis', JSON.stringify({ tree, current, orientation }));
          tx.objectStore('analyses').clear();
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      };
    });
  });
  await page.reload();
  await expect(page.getByRole('tab')).toHaveText(['1. e4 c5']);
  await expect(page.locator('.move.current')).toHaveText(/^c5/);
  expect(await page.evaluate(() => localStorage.getItem('chessly-explorer:workingAnalysis'))).toBeNull();
});
