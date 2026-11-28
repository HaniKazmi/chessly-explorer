// Checks an exported chessly-book.json before it is uploaded to Drive as the
// book every device loads: npm run book:check -- ~/Downloads/chessly-book.json
import { readFileSync } from 'node:fs';

const src = process.argv[2];
if (!src) {
  console.error('Usage: npm run book:check -- <path to chessly-book.json>');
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

// A study listed in a course but contributing no position means its download
// failed during export; uploading that book would silently drop lines.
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

console.log(
  `OK: ${book.courses.length} courses, ${book.studies.length} studies, ${Object.keys(book.positions).length} positions (exported ${book.exportedAt}).`,
);
console.log('Upload it to Google Drive, over the existing book with Manage versions → Upload new version.');
