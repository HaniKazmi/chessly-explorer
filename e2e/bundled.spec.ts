import { expect, test } from '@playwright/test';
import { buildFakeBook } from '../test/fixtures/chessly';

const serveBook = (exportedAt: string) => ({ ...buildFakeBook(), exportedAt });

test('opens with the deployed book, keeps it offline, and takes a newer deploy', async ({ page }) => {
  let deployed: object | null = serveBook('2026-10-19T10:00:00.000Z');
  await page.route('**/book.json', route =>
    deployed ? route.fulfill({ contentType: 'application/json', body: JSON.stringify(deployed) }) : route.abort('internetdisconnected'),
  );

  // No import step: the course panel is there on first open.
  await page.goto('/');
  await expect(page.locator('.candidates')).toContainText('Fake Italian (White)');

  // Server unreachable: the stored copy still loads.
  deployed = null;
  await page.reload();
  await expect(page.locator('.candidates')).toContainText('Fake Italian (White)');

  // A newer deploy replaces the stored copy.
  deployed = { ...serveBook('2026-10-26T10:00:00.000Z'), courses: buildFakeBook().courses.map(c => ({ ...c, name: `${c.name} v2` })) };
  await page.reload();
  await expect(page.locator('.candidates')).toContainText('Fake Italian (White) v2');
});
