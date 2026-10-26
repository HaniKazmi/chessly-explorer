import { describe, expect, it } from 'vitest';
import { exportBook, fetchCourses, HttpError, runPool } from '../src/exporter/exportBook';
import { isReleased } from '../src/shared/chesslyApi';
import { buildFakeBook, mockFetch } from './fixtures/chessly';

const noDelay = () => 0;

describe('exporter', () => {
  it('fetches courses with cookie credentials and skips unreleased ones', async () => {
    const api = mockFetch();
    const courses = (await fetchCourses({ fetch: api.fn })).filter(isReleased);
    expect(courses.map(c => c.id)).toEqual(['course-a', 'course-b', 'course-c']);
  });

  it('builds the same book as merging the fixtures directly', async () => {
    const api = mockFetch();
    const courses = (await fetchCourses({ fetch: api.fn })).filter(isReleased);
    const progress: number[] = [];
    const { book, failures } = await exportBook(courses, { fetch: api.fn, onProgress: p => progress.push(p.done) });
    expect(failures).toEqual([]);
    const expected = buildFakeBook();
    expect({ ...book, exportedAt: '' }).toEqual({ ...expected, exportedAt: '' });
    expect(progress.at(-1)).toBe(2 * book.studies.length);
  });

  it('never calls progress endpoints and keeps at most 3 requests in flight', async () => {
    const api = mockFetch();
    const courses = (await fetchCourses({ fetch: api.fn })).filter(isReleased);
    await exportBook(courses, { fetch: api.fn });
    expect(api.calls.some(u => /progress/i.test(u))).toBe(false);
    expect(api.calls.every(u => u.startsWith('https://cag.chessly.com/beta/openings/'))).toBe(true);
    expect(api.maxInFlight).toBeLessThanOrEqual(3);
  });

  it('retries server errors and reports studies that still fail', async () => {
    const api = mockFetch();
    let flaky = 0;
    const fetchFn = async (url: string, init?: RequestInit) => {
      if (url.endsWith('st-a2/moves') && flaky++ === 0) return new Response('', { status: 503 });
      if (url.endsWith('st-b1/comments')) return new Response('', { status: 404 });
      return api.fn(url, init);
    };
    const courses = (await fetchCourses({ fetch: api.fn })).filter(isReleased);
    const { book, failures } = await exportBook(courses, { fetch: fetchFn, retryDelayMs: noDelay });
    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatch(/Fake Ruy.*404/);
    // The flaky study made it in after the retry.
    expect(Object.values(book.positions).some(p => Object.values(p.moves ?? {}).some(m => m.src.includes(book.studies.findIndex(s => s.id === 'st-a2'))))).toBe(true);
    // The failed study contributes nothing.
    const b1 = book.studies.findIndex(s => s.id === 'st-b1');
    expect(Object.values(book.positions).some(p => Object.values(p.moves ?? {}).some(m => m.src.includes(b1)))).toBe(false);
  });

  it('rides out rate-limit blocks that look like network errors, pausing all workers together', async () => {
    // Chessly's pattern: a burst of successes, then every request fails for a
    // while, with no CORS headers, so fetch rejects instead of returning 503.
    const api = mockFetch();
    let served = 0;
    let blockedUntil = 0;
    let blockedCalls = 0;
    const fetchFn = async (url: string, init?: RequestInit) => {
      if (Date.now() < blockedUntil) {
        blockedCalls++;
        throw new TypeError('Failed to fetch');
      }
      if (++served % 6 === 0) blockedUntil = Date.now() + 40;
      return api.fn(url, init);
    };
    const courses = (await fetchCourses({ fetch: api.fn })).filter(isReleased);
    const { book, failures } = await exportBook(courses, { fetch: fetchFn, retryDelayMs: n => 15 * n });
    expect(failures).toEqual([]);
    expect({ ...book, exportedAt: '' }).toEqual({ ...buildFakeBook(), exportedAt: '' });
    // With a shared pause, a block costs a handful of failed calls, not one per worker per short retry.
    expect(blockedCalls).toBeLessThan(served);
  });

  it('surfaces 401 when not logged in', async () => {
    const fetchFn = async () => new Response('', { status: 401 });
    await expect(fetchCourses({ fetch: fetchFn })).rejects.toBeInstanceOf(HttpError);
  });

  it('runPool respects the limit and runs everything', async () => {
    let active = 0;
    let peak = 0;
    const done: number[] = [];
    await runPool(
      Array.from({ length: 10 }, (_, i) => async () => {
        peak = Math.max(peak, ++active);
        await new Promise(r => setTimeout(r, 2));
        active--;
        done.push(i);
      }),
      3,
    );
    expect(peak).toBe(3);
    expect(done.sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
});
