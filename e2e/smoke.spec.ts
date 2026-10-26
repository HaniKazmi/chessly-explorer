import { expect, test, type Page } from '@playwright/test';
import { buildFakeBook } from '../test/fixtures/chessly';

async function clickSquare(page: Page, square: string) {
  const box = (await page.locator('cg-board').boundingBox())!;
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]);
  // Board is oriented with White at the bottom.
  await page.mouse.click(box.x + ((file + 0.5) * box.width) / 8, box.y + ((8 - rank + 0.5) * box.height) / 8);
}

test('import a book, set up a position, see and play the course move', async ({ page }) => {
  // Start without a deployed book, whatever data/ holds.
  await page.route('**/book.json', route => route.fulfill({ status: 404 }));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'No courses imported yet' })).toBeVisible();

  await page.getByTestId('book-file').setInputFiles({
    name: 'chessly-book.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(buildFakeBook())),
  });
  await expect(page.getByRole('button', { name: 'Edit position' })).toBeVisible();

  // Editor: load 1.e4 e5 2.Nf3 Nc6 minus the f3 knight, then place it by hand.
  await page.getByRole('button', { name: 'Edit position' }).click();
  await page.getByRole('button', { name: 'Clear board' }).click();
  await expect(page.getByRole('alert')).toHaveText('The board is empty.');
  await expect(page.getByRole('button', { name: /Done/ })).toBeDisabled();
  const fen = page.getByLabel('FEN');
  await fen.fill('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/8/PPPP1PPP/RNBQKB1R w KQkq - 0 1');
  await fen.blur();
  await page.locator('[data-piece="white-knight"]').click();
  await clickSquare(page, 'f3');
  await expect(fen).toHaveValue('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 1');
  await page.getByRole('button', { name: /Done/ }).click();

  // Course panel: both White courses' moves, grouped by course, with explanations.
  const candidates = page.locator('.candidates');
  await expect(candidates.getByRole('button', { name: 'Bc4' }).first()).toBeVisible();
  await expect(candidates.getByRole('button', { name: 'Bb5' })).toBeVisible();
  await expect(candidates).toContainText('FAKE COMMENT A1: the bishop will look at f7.');
  await expect(candidates.getByRole('link', { name: /Giuoco Fake/ }).first()).toHaveAttribute(
    'href',
    'https://chessly.com/courses/course-a/chapters/ch-a1/studies/st-a1',
  );
  // Candidate arrows are drawn.
  await expect(page.locator('.cg-shapes g')).not.toHaveCount(0);

  await candidates.getByRole('button', { name: 'Bc4' }).first().click();
  await expect(page.locator('.move-tree .move.current')).toHaveText('1. Bc4');
  // Explanations sit next to the moves they explain, not repeated in a separate card.
  await expect(candidates).toContainText('FAKE COMMENT C1: counterattack e4.');
  await expect(candidates).toContainText('FAKE COMMENT A2: opponent mirrors with Bc5; c3 prepares d4.');
  await expect(page.getByRole('heading', { name: 'Why Bc4?' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Course marks' })).toBeVisible();
  // Courses disagree on Black's reply: course A expects Bc5, course C plays Nf6.
  await expect(candidates.getByRole('button', { name: 'Bc5' })).toBeVisible();
  await expect(candidates.getByRole('button', { name: 'Nf6' })).toBeVisible();

  // Leave the book and get told what the course expected.
  await page.getByRole('button', { name: 'Paste' }).click();
  await page.getByRole('textbox').fill('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. d3');
  await page.getByRole('button', { name: 'Load' }).click();
  // Loading a line lands on its last move.
  await expect(page.locator('.move-tree .move.current')).toHaveText(/^4\. d3/);
  await expect(page.getByRole('status')).toContainText('You left Giuoco Fake at 4. d3');
  await expect(page.getByRole('status')).toContainText('the course plays c3 here.');
  await page.getByRole('button', { name: 'Jump back' }).click();
  await expect(page.locator('.move-tree .move.current')).toHaveText('Bc5');
});
