import { validateBook, type Book } from '../shared/book';
import { loadPref, savePref } from './storage';

// The book is served by Plot Device's sheets function (functions/sheets in
// HaniKazmi/plot-device), behind its Google sign-in, rather than shipped with
// the site: the site is public and the book is paid course content.
// Both values are public (they end up in the bundle) and set at build time.
export const BOOK_URL: string | undefined = import.meta.env.VITE_BOOK_URL?.replace(/\/+$/, '') || undefined;
export const GOOGLE_CLIENT_ID: string | undefined = import.meta.env.VITE_GOOGLE_CLIENT_ID || undefined;
/** Without both, the app runs on manual import alone (local development). */
export const REMOTE_CONFIGURED = !!(BOOK_URL && GOOGLE_CLIENT_ID);

/**
 * Not `Authorization`: Cloud Run reads any bearer token there as a Google
 * credential and refuses it before the function runs.
 */
const SESSION_HEADER = 'X-Plot-Session';

export interface Session {
  token: string;
  /** Milliseconds since the epoch, as the function states it. */
  expiresAt: number;
}

const SESSION_KEY = 'session';
const ETAG_KEY = 'bookEtag';

export function loadSession(now = Date.now()): Session | undefined {
  const s = loadPref<Session | null>(SESSION_KEY, null);
  if (!s || typeof s.token !== 'string' || typeof s.expiresAt !== 'number') return undefined;
  if (s.expiresAt <= now) {
    clearSession();
    return undefined;
  }
  return s;
}

export const saveSession = (s: Session) => savePref(SESSION_KEY, s);
export const clearSession = () => savePref(SESSION_KEY, null);

/** The ETag of the copy in IndexedDB, sent back so an unchanged book costs a 304. */
export const loadEtag = () => loadPref<string | null>(ETAG_KEY, null) ?? undefined;
export const saveEtag = (etag: string | undefined) => savePref(ETAG_KEY, etag ?? null);

/** The signed-in address, read from the session token's payload (`v1.<payload>.<sig>`), for display only. */
export function sessionEmail(s: Session): string | undefined {
  try {
    const payload = s.token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const email = JSON.parse(atob(payload)).email;
    return typeof email === 'string' ? email : undefined;
  } catch {
    return undefined;
  }
}

const errorText = async (res: Response) => {
  const body = (await res.json().catch(() => undefined)) as { error?: string } | undefined;
  return body?.error ?? `HTTP ${res.status}`;
};

/** Trades a Google access token from the sign-in popup for the function's month-long session. */
export async function createSession(accessToken: string, fetchFn: typeof fetch = fetch): Promise<Session> {
  const res = await fetchFn(`${BOOK_URL}/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accessToken }),
  });
  if (res.ok) return (await res.json()) as Session;
  if (res.status === 403) throw new Error('This Google account isn’t allowed to read the book.');
  if (res.status === 401) throw new Error('Google didn’t accept the sign-in. Please try again.');
  throw new Error(`Sign-in failed: ${await errorText(res)}`);
}

export type RemoteResult =
  | { kind: 'book'; book: Book; etag: string | undefined }
  | { kind: 'unchanged' }
  /** The session is over (expired, or the secret was rotated): sign in again. */
  | { kind: 'signed-out' }
  | { kind: 'error'; message: string };

export async function fetchRemoteBook(session: Session, etag: string | undefined, fetchFn: typeof fetch = fetch): Promise<RemoteResult> {
  let res: Response;
  try {
    res = await fetchFn(`${BOOK_URL}/book`, {
      headers: { [SESSION_HEADER]: session.token, ...(etag ? { 'If-None-Match': etag } : {}) },
      // The app does its own revalidation with If-None-Match; with the HTTP
      // cache involved, a 304 would come back as the cached 200 and the 12 MB
      // book would be parsed again on every start.
      cache: 'no-store',
    });
  } catch {
    return { kind: 'error', message: 'Couldn’t reach the book server (offline?). Showing the copy saved on this device.' };
  }
  if (res.status === 304) return { kind: 'unchanged' };
  if (res.status === 401) return { kind: 'signed-out' };
  if (!res.ok) return { kind: 'error', message: `Couldn’t load the book: ${await errorText(res)}` };
  let data: unknown;
  try {
    data = await res.json();
  } catch {
    return { kind: 'error', message: 'The book server sent something that isn’t JSON.' };
  }
  const problem = validateBook(data);
  if (problem) return { kind: 'error', message: `The book in Drive isn’t usable: ${problem}` };
  return { kind: 'book', book: data as Book, etag: res.headers.get('ETag') ?? undefined };
}

/**
 * Whichever book was exported later. A manual import of a fresh export wins
 * over an older book from Drive, and a new upload wins over an older import.
 */
export function newerBook(a: Book | undefined, b: Book | undefined): Book | undefined {
  if (!a || !b) return a ?? b;
  return b.exportedAt > a.exportedAt ? b : a;
}
