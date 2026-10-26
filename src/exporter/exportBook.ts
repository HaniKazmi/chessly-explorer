import { BookBuilder } from '../shared/buildBook';
import type { Book } from '../shared/book';
import {
  CHESSLY_API_BASE,
  type ChesslyComments,
  type ChesslyCourse,
  type ChesslyCourseTree,
  type ChesslyMoves,
} from '../shared/chesslyApi';

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface ExportProgress {
  done: number;
  total: number;
  label: string;
}

export interface ExportOptions {
  fetch?: FetchLike;
  concurrency?: number;
  onProgress?: (p: ExportProgress) => void;
  signal?: AbortSignal;
  /** Pause after the n-th retryable failure in a row (1-based); injectable so tests don't wait. */
  retryDelayMs?: (attempt: number) => number;
}

export interface ExportResult {
  book: Book;
  /** Studies whose data couldn't be fetched; the book is still usable without them. */
  failures: string[];
  warnings: string[];
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly url: string,
  ) {
    super(`HTTP ${status} for ${url}`);
  }
}

// Chessly's API rate-limits in windows: on a full export it answers ~125
// requests, then returns 503 to everything for a while, repeatedly (252 of
// ~1000 study requests in one run). The 503s carry no CORS headers, so the
// browser reports them as a network error rather than a status. Retries
// therefore have to outlast a whole block, which takes several attempts with
// growing pauses.
const MAX_ATTEMPTS = 8;
const MAX_DELAY_MS = 30_000;

// Only these read-only endpoints are ever requested. In particular nothing under
// /progress is called and no lesson page is opened, since those register
// practice sessions on the user's account.
const endpoints = {
  courses: () => `${CHESSLY_API_BASE}/openings/courses`,
  tree: (courseId: string) => `${CHESSLY_API_BASE}/openings/courses/${courseId}/tree`,
  moves: (studyId: string) => `${CHESSLY_API_BASE}/openings/courses/studies/${studyId}/moves`,
  comments: (studyId: string) => `${CHESSLY_API_BASE}/openings/courses/studies/${studyId}/comments`,
};

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (ms <= 0) return resolve();
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => (clearTimeout(t), reject(signal.reason)), { once: true });
  });

/**
 * Returns a JSON getter whose calls share one cool-down. A retryable failure on
 * any request pauses every request, because during a rate-limit block the other
 * workers' requests fail too and only burn their own attempts. The pause grows
 * with the number of failures in a row across all requests and resets on the
 * first success, so a block costs a few long waits instead of many short ones.
 */
export function makeGetJson(opts: ExportOptions) {
  const doFetch = opts.fetch ?? ((url, init) => fetch(url, init));
  const delay = opts.retryDelayMs ?? (n => Math.min(MAX_DELAY_MS, 2000 * 2 ** (n - 1)));
  let pausedUntil = 0;
  let failStreak = 0;
  return async function getJson<T>(url: string): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      await sleep(pausedUntil - Date.now(), opts.signal);
      opts.signal?.throwIfAborted();
      let res: Response | undefined;
      let error: unknown;
      try {
        // Auth is the user's chessly.com session cookie; there is no token to send.
        res = await doFetch(url, { credentials: 'include', signal: opts.signal });
      } catch (e) {
        if (opts.signal?.aborted) throw e;
        error = e;
      }
      if (res?.ok) {
        failStreak = 0;
        return (await res.json()) as T;
      }
      // 401/403/404 won't change on retry; rate limits, server errors and
      // CORS-less error responses (seen as network errors) might.
      if (res && !(res.status === 429 || res.status >= 500)) throw new HttpError(res.status, url);
      if (attempt >= MAX_ATTEMPTS) throw error ?? new HttpError(res?.status ?? 0, url);
      const retryAfter = Number(res?.headers.get('Retry-After')) * 1000 || 0;
      pausedUntil = Math.max(pausedUntil, Date.now() + Math.max(retryAfter, delay(++failStreak)));
    }
  };
}

export async function fetchCourses(opts: ExportOptions = {}): Promise<ChesslyCourse[]> {
  return makeGetJson(opts)<ChesslyCourse[]>(endpoints.courses());
}

/** Runs `tasks` with at most `limit` in flight, so the export doesn't hammer Chessly. */
export async function runPool(tasks: (() => Promise<void>)[], limit: number): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < tasks.length) await tasks[next++]();
  };
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
}

export async function exportBook(courses: ChesslyCourse[], opts: ExportOptions = {}): Promise<ExportResult> {
  const getJson = makeGetJson(opts);
  const limit = opts.concurrency ?? 3;
  const builder = new BookBuilder();
  const failures: string[] = [];

  const trees = new Map<string, ChesslyCourseTree>();
  let done = 0;
  opts.onProgress?.({ done, total: courses.length, label: 'Reading course outlines…' });
  await runPool(
    courses.map(course => async () => {
      trees.set(course.id, await getJson<ChesslyCourseTree>(endpoints.tree(course.id)));
      opts.onProgress?.({ done: ++done, total: courses.length, label: `Outline: ${course.name}` });
    }),
    limit,
  );

  // Courses are added in the user's order (not fetch-completion order) so study
  // indices are deterministic.
  const jobs: { course: ChesslyCourse; studyId: string; label: string }[] = [];
  for (const course of courses) {
    const tree = trees.get(course.id)!;
    builder.addCourse(course, tree);
    for (const ch of tree.chapters)
      for (const st of ch.studies) jobs.push({ course, studyId: st.id, label: `${course.name} › ${ch.name} › ${st.name}` });
  }

  const moves: (ChesslyMoves | undefined)[] = new Array(jobs.length);
  const comments: (ChesslyComments | undefined)[] = new Array(jobs.length);
  const failed = new Set<number>();
  // Moves and comments are separate pool tasks so the limit counts requests, not studies.
  const tasks = jobs.flatMap((job, i) =>
    (['moves', 'comments'] as const).map(kind => async () => {
      try {
        if (kind === 'moves') moves[i] = await getJson<ChesslyMoves>(endpoints.moves(job.studyId));
        else comments[i] = await getJson<ChesslyComments>(endpoints.comments(job.studyId));
      } catch (e) {
        if (opts.signal?.aborted) throw e;
        if (!failed.has(i)) failures.push(`${job.label}: ${e instanceof Error ? e.message : String(e)}`);
        failed.add(i);
      }
      opts.onProgress?.({ done: ++done, total: tasks.length, label: job.label });
    }),
  );
  done = 0;
  opts.onProgress?.({ done, total: tasks.length, label: 'Downloading studies…' });
  await runPool(tasks, limit);

  jobs.forEach((job, i) => {
    if (!failed.has(i)) builder.addStudy(job.course.id, job.studyId, moves[i]!, comments[i]!);
  });

  return { book: builder.build(), failures, warnings: builder.warnings };
}
