import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { buildFakeBook, fakeApi } from '../test/fixtures/chessly';

// Runs the built bookmarklet on a stand-in chessly.com page whose API is served
// from the synthetic fixtures (real Chessly is never contacted).
test('bookmarklet exports the selected courses as chessly-book.json', async ({ page, context }) => {
  const routes = fakeApi();
  const requested: string[] = [];
  await context.addCookies([{ name: 'session', value: 'fake', domain: '.chessly.com', path: '/', secure: true, sameSite: 'None' }]);
  await page.route('https://chessly.com/**', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Chessly</title><body></body>' }));
  await page.route('https://cag.chessly.com/**', async route => {
    const url = route.request().url();
    requested.push(url);
    const cors = { 'access-control-allow-origin': 'https://chessly.com', 'access-control-allow-credentials': 'true' };
    const cookie = (await route.request().allHeaders()).cookie ?? '';
    if (!cookie.includes('session=fake')) return route.fulfill({ status: 401, headers: cors, body: 'unauthorized' });
    if (!routes.has(url)) return route.fulfill({ status: 404, headers: cors, body: 'not found' });
    return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(routes.get(url)) });
  });

  await page.goto('https://chessly.com/courses');
  const bookmarklet = readFileSync(new URL('../public/exporter/bookmarklet.txt', import.meta.url), 'utf8');
  expect(bookmarklet.startsWith('javascript:')).toBe(true);
  await page.addScriptTag({ content: decodeURIComponent(bookmarklet.slice('javascript:'.length)) });

  const dialog = page.locator('#chessly-explorer-exporter');
  await expect(dialog.getByText('Fake Italian (White)')).toBeVisible();
  // Unreleased ("Coming soon") courses aren't offered.
  await expect(dialog.getByText('Fake Unreleased')).toHaveCount(0);
  await dialog.getByRole('checkbox', { name: 'Fake Spanish (White)' }).uncheck();

  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Export' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('chessly-book.json');
  const book = JSON.parse(readFileSync(await file.path(), 'utf8'));
  await expect(dialog.getByText(/Done: 2 course\(s\)/)).toBeVisible();

  expect(book.courses.map((c: { id: string }) => c.id)).toEqual(['course-a', 'course-c']);
  const full = buildFakeBook();
  expect(Object.keys(book.positions).length).toBeLessThan(Object.keys(full.positions).length);
  expect(requested.some(u => /progress/i.test(u))).toBe(false);
  expect(requested.some(u => u.includes('st-b1'))).toBe(false);

  // The Save button re-downloads the same book, for when the browser held back
  // the automatic download.
  const again = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Save chessly-book.json' }).click();
  expect(JSON.parse(readFileSync(await (await again).path(), 'utf8'))).toEqual(book);
});
