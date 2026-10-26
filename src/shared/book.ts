// The merged book file the exporter downloads and the app imports.
//
// Moves and comments refer to studies by index into `studies` rather than
// repeating {courseId, chapterId, studyId} UUID triples: the same move is
// usually taught by many variations and studies, and the triples would make up
// most of the file.

import type { ChesslyMarks } from './chesslyApi';

export const BOOK_FORMAT = 'chessly-explorer-book';
export const BOOK_VERSION = 1;

export type Color = 'white' | 'black';

export interface BookChapter {
  id: string;
  name: string;
  index: number;
  /** Indices into Book.studies, in course order. */
  studies: number[];
}

export interface BookCourse {
  id: string;
  name: string;
  shortName?: string;
  color: Color;
  chapters: BookChapter[];
}

export interface BookStudy {
  id: string;
  name: string;
  index: number;
  courseId: string;
  chapterId: string;
}

export interface BookMove {
  /** Normalized key of the position after the move. */
  next: string;
  /** Indices into Book.studies that teach this move here. */
  src: number[];
}

export interface BookComment {
  text: string;
  arrows?: ChesslyMarks;
  highlights?: ChesslyMarks;
  /** Indices into Book.studies whose line shows this comment at this position. */
  src: number[];
}

export interface BookPosition {
  /** Keyed by SAN as written by Chessly. */
  moves?: Record<string, BookMove>;
  /**
   * Comments shown at this position. At the course side's turn (most of them)
   * they explain the opponent's last move and what the course plays next.
   */
  comments?: BookComment[];
}

export interface Book {
  format: typeof BOOK_FORMAT;
  version: typeof BOOK_VERSION;
  exportedAt: string;
  courses: BookCourse[];
  studies: BookStudy[];
  /** Keyed by normalized FEN (see shared/fen.ts). */
  positions: Record<string, BookPosition>;
}

/** Structural check of an imported file; returns an error message or undefined. */
export function validateBook(data: unknown): string | undefined {
  if (!data || typeof data !== 'object') return 'Not a JSON object.';
  const b = data as Partial<Book>;
  if (b.format !== BOOK_FORMAT) return 'This is not a chessly-explorer book file (missing "format").';
  if (b.version !== BOOK_VERSION) return `Unsupported book version ${String(b.version)}; re-export with the current bookmarklet.`;
  if (!Array.isArray(b.courses) || !Array.isArray(b.studies)) return 'Book is missing its course list.';
  if (!b.positions || typeof b.positions !== 'object') return 'Book is missing its positions.';
  return undefined;
}
