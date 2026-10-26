// Wraps the built exporter IIFE into a bookmarklet URL and a console snippet.
import { readFileSync, writeFileSync } from 'node:fs';

const dir = new URL('../public/exporter/', import.meta.url);
const code = readFileSync(new URL('exporter.js', dir), 'utf8').trim();

// encodeURIComponent keeps characters like %, # and newlines from being
// interpreted by the browser's URL parser before the code runs.
const bookmarklet = `javascript:${encodeURIComponent(`(()=>{${code}\n})();void 0`)}`;
writeFileSync(new URL('bookmarklet.txt', dir), bookmarklet);
writeFileSync(new URL('console-snippet.js', dir), code + '\n');
console.log(`bookmarklet: ${(bookmarklet.length / 1024).toFixed(1)} KiB → public/exporter/bookmarklet.txt`);
console.log(`console snippet → public/exporter/console-snippet.js`);
