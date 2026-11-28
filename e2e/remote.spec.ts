import { expect, test } from '@playwright/test';
import { buildFakeBook } from '../test/fixtures/chessly';
import { fakeBackend } from './fakeBackend';

const renamed = (suffix: string) => ({
  ...buildFakeBook(),
  exportedAt: '2026-11-01T10:00:00.000Z',
  courses: buildFakeBook().courses.map(c => ({ ...c, name: `${c.name}${suffix}` })),
});

test('signs in with Google, loads the book, revalidates it, and picks up a new upload', async ({ page }) => {
  const backend = await fakeBackend(page, { book: { body: buildFakeBook(), etag: '"m1"' } });

  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in with Google' }).click();
  await expect(page.locator('.candidates')).toContainText('Fake Italian (White)');
  expect(await backend.bookRequests[0].headerValue('if-none-match')).toBeNull();

  // Next start: the stored copy is current, so the server answers 304.
  await page.reload();
  await expect(page.locator('.candidates')).toContainText('Fake Italian (White)');
  await expect.poll(() => backend.bookRequests.length).toBe(2);
  expect(await backend.bookRequests[1].headerValue('if-none-match')).toBe('"m1"');
  await expect(page.locator('.banner.neutral')).toHaveCount(0);

  // A new version uploaded to Drive replaces the stored copy.
  backend.book = { body: renamed(' v2'), etag: '"m2"' };
  await page.reload();
  await expect(page.locator('.candidates')).toContainText('Fake Italian (White) v2');

  // Session over: the book stays, and the app asks to sign in again.
  backend.book = null;
  await page.reload();
  await expect(page.getByText('Your sign-in has expired')).toBeVisible();
  await expect(page.locator('.candidates')).toContainText('Fake Italian (White) v2');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();

  // Signing out takes the book with it.
  backend.book = { body: renamed(' v2'), etag: '"m2"' };
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Book' }).click();
  await expect(page.getByText('me@example.com')).toBeVisible();
  page.once('dialog', d => d.accept());
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in to load your courses' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Sign in to load your courses' })).toBeVisible();
});

test('explains an account that is not allowed', async ({ page }) => {
  await fakeBackend(page, { allowed: false });
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in with Google' }).click();
  await expect(page.getByRole('alert')).toHaveText('This Google account isn’t allowed to read the book.');
});
