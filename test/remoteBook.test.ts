import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { clearSession, createSession, fetchRemoteBook, loadSession, newerBook, saveSession, sessionEmail } from '../src/lib/remoteBook';
import { buildFakeBook } from './fixtures/chessly';

const at = (exportedAt: string) => ({ ...buildFakeBook(), exportedAt });
const session = { token: 'v1.payload.sig', expiresAt: Date.now() + 86_400_000 };

/** A fetch stand-in recording the last request. */
function server(respond: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const seen: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string, init: RequestInit = {}) => {
    seen.push({ url, init });
    return respond(url, init);
  }) as unknown as typeof fetch;
  return { fn, seen };
}

describe('fetchRemoteBook', () => {
  it('sends the session in its own header and the stored ETag, bypassing the HTTP cache', async () => {
    const book = at('2026-10-26T10:00:00.000Z');
    const s = server(() => new Response(JSON.stringify(book), { headers: { ETag: '"m1"' } }));
    const r = await fetchRemoteBook(session, '"m0"', s.fn);

    expect(r).toEqual({ kind: 'book', book, etag: '"m1"' });
    expect(s.seen[0].url).toBe('https://book.test/book');
    expect(s.seen[0].init.headers).toEqual({ 'X-Plot-Session': session.token, 'If-None-Match': '"m0"' });
    expect(s.seen[0].init.cache).toBe('no-store');
  });

  it('reads 304 as unchanged and 401 as signed out', async () => {
    expect(await fetchRemoteBook(session, '"m1"', server(() => new Response(null, { status: 304 })).fn)).toEqual({ kind: 'unchanged' });
    expect(await fetchRemoteBook(session, undefined, server(() => new Response('{}', { status: 401 })).fn)).toEqual({ kind: 'signed-out' });
  });

  it("reports the function's error, an unusable book and being offline as errors, never as signed out", async () => {
    const fault = await fetchRemoteBook(session, undefined, server(() => new Response(JSON.stringify({ error: 'Drive answered 404' }), { status: 502 })).fn);
    expect(fault).toEqual({ kind: 'error', message: 'Couldn’t load the book: Drive answered 404' });

    const wrong = await fetchRemoteBook(session, undefined, server(() => new Response(JSON.stringify({ format: 'other' }))).fn);
    expect(wrong.kind).toBe('error');

    const offline = await fetchRemoteBook(session, undefined, server(() => Promise.reject(new TypeError('Failed to fetch'))).fn);
    expect(offline.kind).toBe('error');
  });
});

describe('createSession', () => {
  it('trades the Google access token for a session', async () => {
    const s = server(() => new Response(JSON.stringify(session)));
    expect(await createSession('ya29.x', s.fn)).toEqual(session);
    expect(s.seen[0].url).toBe('https://book.test/session');
    expect(JSON.parse(s.seen[0].init.body as string)).toEqual({ accessToken: 'ya29.x' });
  });

  it('explains an account that is not on the allowlist', async () => {
    await expect(createSession('ya29.x', server(() => new Response('{}', { status: 403 })).fn)).rejects.toThrow(/isn’t allowed/);
  });
});

describe('session storage', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    globalThis.localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    } as Storage;
  });
  afterEach(() => {
    delete (globalThis as { localStorage?: Storage }).localStorage;
  });

  it('keeps a live session and drops an expired one', () => {
    saveSession(session);
    expect(loadSession()).toEqual(session);
    expect(loadSession(session.expiresAt + 1)).toBeUndefined();
    expect(loadSession()).toBeUndefined();
    saveSession(session);
    clearSession();
    expect(loadSession()).toBeUndefined();
  });

  it('reads the signed-in address from the token payload', () => {
    const payload = Buffer.from(JSON.stringify({ email: 'me@example.com', exp: 1 })).toString('base64url');
    expect(sessionEmail({ token: `v1.${payload}.sig`, expiresAt: 0 })).toBe('me@example.com');
    expect(sessionEmail({ token: 'garbage', expiresAt: 0 })).toBeUndefined();
  });
});

describe('newerBook', () => {
  it('keeps whichever book was exported later, and the stored one on a tie', () => {
    const older = at('2026-10-19T10:00:00.000Z');
    const newer = at('2026-10-26T10:00:00.000Z');
    expect(newerBook(older, newer)).toBe(newer);
    expect(newerBook(newer, older)).toBe(newer);
    expect(newerBook(undefined, older)).toBe(older);
    expect(newerBook(older, undefined)).toBe(older);
    expect(newerBook(undefined, undefined)).toBeUndefined();
    expect(newerBook(older, at(older.exportedAt))).toBe(older);
  });
});
