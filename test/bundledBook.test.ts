import { describe, expect, it } from 'vitest';
import { fetchBundledBook, newerBook } from '../src/lib/bundledBook';
import { buildFakeBook } from './fixtures/chessly';

const at = (exportedAt: string) => ({ ...buildFakeBook(), exportedAt });
const respond = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });

describe('bundled book', () => {
  it('loads a valid deployed book and revalidates it on every start', async () => {
    let init: RequestInit | undefined;
    const book = at('2026-10-26T10:00:00.000Z');
    const got = await fetchBundledBook(async (_url, i) => {
      init = i;
      return new Response(JSON.stringify(book));
    });
    expect(got?.exportedAt).toBe(book.exportedAt);
    expect(init?.cache).toBe('no-cache');
  });

  it('treats a missing, malformed or unreachable book as no book', async () => {
    expect(await fetchBundledBook(respond('not found', 404))).toBeUndefined();
    expect(await fetchBundledBook(respond({ format: 'something-else' }))).toBeUndefined();
    expect(await fetchBundledBook(async () => new Response('{not json'))).toBeUndefined();
    expect(await fetchBundledBook(async () => Promise.reject(new TypeError('Failed to fetch')))).toBeUndefined();
  });

  it('keeps whichever book was exported later', () => {
    const older = at('2026-10-19T10:00:00.000Z');
    const newer = at('2026-10-26T10:00:00.000Z');
    expect(newerBook(older, newer)).toBe(newer);
    expect(newerBook(newer, older)).toBe(newer);
    expect(newerBook(undefined, older)).toBe(older);
    expect(newerBook(older, undefined)).toBe(older);
    expect(newerBook(undefined, undefined)).toBeUndefined();
    // Same export on both sides: keep the stored one, so nothing is rewritten.
    const same = at(older.exportedAt);
    expect(newerBook(older, same)).toBe(older);
  });
});
