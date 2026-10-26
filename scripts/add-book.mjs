// Checks an exported chessly-book.json and stores it as the book the app ships
// with: npm run book:add -- ~/Downloads/chessly-book.json
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const src = process.argv[2];
const dest = new URL('../data/chessly-book.json', import.meta.url);
if (!src) {
  console.error('Usage: npm run book:add -- <path to chessly-book.json>');
  process.exit(1);
}

const book = JSON.parse(readFileSync(src, 'utf8'));
const problem =
  book.format !== 'chessly-explorer-book' ? 'not a chessly-explorer book (missing "format")'
  : book.version !== 1 ? `unsupported book version ${book.version}`
  : !Array.isArray(book.courses) || !Array.isArray(book.studies) || typeof book.positions !== 'object' ? 'missing courses, studies or positions'
  : undefined;
if (problem) {
  console.error(`${src}: ${problem}`);
  process.exit(1);
}

const stats = b => ({ courses: b.courses.length, studies: b.studies.length, positions: Object.keys(b.positions).length, exportedAt: b.exportedAt });
const next = stats(book);
const prev = existsSync(dest) ? stats(JSON.parse(readFileSync(dest, 'utf8'))) : undefined;

// A study listed in a course but contributing no position means its download
// failed during export; shipping that book would silently drop lines.
const used = new Set();
for (const p of Object.values(book.positions)) {
  for (const m of Object.values(p.moves ?? {})) m.src.forEach(i => used.add(i));
  for (const c of p.comments ?? []) c.src.forEach(i => used.add(i));
}
const empty = book.studies.filter((_, i) => !used.has(i));
if (empty.length && !process.argv.includes('--allow-missing')) {
  console.error(`${empty.length} of ${book.studies.length} studies have no moves, so the export is incomplete. Re-export, or pass --allow-missing.`);
  for (const s of empty.slice(0, 10)) console.error(`  - ${s.name}`);
  process.exit(1);
}

// One key per line: re-exports then diff by position instead of as one
// multi-megabyte line.
mkdirSync(new URL('../data/', import.meta.url), { recursive: true });
writeFileSync(dest, JSON.stringify(book, null, 1) + '\n');

const fmt = s => `${s.courses} courses, ${s.studies} studies, ${s.positions} positions (exported ${s.exportedAt})`;
if (prev) console.log(`was: ${fmt(prev)}`);
console.log(`now: ${fmt(next)} → data/chessly-book.json`);
