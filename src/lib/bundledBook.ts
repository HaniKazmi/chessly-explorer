import { validateBook, type Book } from '../shared/book';

/**
 * The book deployed next to the app (see the bundled-book plugin in
 * vite.config.ts), or undefined when there is none or it can't be reached.
 *
 * `no-cache` revalidates with the server on every start, so an unchanged book
 * costs a 304 rather than a multi-MB download, and a redeploy is picked up on
 * the next start instead of whenever the HTTP cache expires.
 */
export async function fetchBundledBook(fetchFn: typeof fetch = fetch): Promise<Book | undefined> {
  try {
    const res = await fetchFn('./book.json', { cache: 'no-cache' });
    if (!res.ok) return undefined;
    const data: unknown = await res.json();
    return validateBook(data) ? undefined : (data as Book);
  } catch {
    return undefined;
  }
}

/**
 * Whichever book was exported later. A manual import of a fresh export wins
 * over an older deployed book, and a redeploy wins over an older import.
 */
export function newerBook(a: Book | undefined, b: Book | undefined): Book | undefined {
  if (!a || !b) return a ?? b;
  return b.exportedAt > a.exportedAt ? b : a;
}
