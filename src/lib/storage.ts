import { del, get, set } from 'idb-keyval';
import type { Book } from '../shared/book';

// The book can be several MB, beyond comfortable localStorage limits, so it
// lives in IndexedDB. Small UI preferences stay in localStorage.
const BOOK_KEY = 'book';

export const loadBook = () => get<Book>(BOOK_KEY);
export const saveBook = (book: Book) => set(BOOK_KEY, book);
export const clearBook = () => del(BOOK_KEY);

const PREFIX = 'chessly-explorer:';

export function loadPref<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function savePref(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Private mode or quota: preferences just won't persist.
  }
}
