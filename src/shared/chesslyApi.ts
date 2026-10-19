// Response shapes of Chessly's API (https://cag.chessly.com/beta) as observed in
// the browser. Only the fields this project reads are typed; everything else is
// ignored so that additions on Chessly's side don't break the exporter.

export const CHESSLY_API_BASE = 'https://cag.chessly.com/beta';

export interface ChesslyCourse {
  id: string;
  name: string;
  shortName?: string;
  description?: string;
  color: 'W' | 'B';
  imageUrl?: string;
  tags?: string[];
  createdAt?: string;
}

export interface ChesslyTile {
  id: string;
  kind: string;
  index: number;
  required?: boolean;
}

export interface ChesslyStudy {
  id: string;
  name: string;
  index: number;
  tiles?: ChesslyTile[];
}

export interface ChesslyChapter {
  id: string;
  name: string;
  index: number;
  studies: ChesslyStudy[];
}

export interface ChesslyCourseTree {
  id: string;
  chapters: ChesslyChapter[];
}

export interface ChesslyMoveEntry {
  fen: string;
  nextFen: string;
  san: string;
  variationId?: string;
  variationIndex?: number;
}

/** Keyed by full FEN (including Chessly's always-set ep square and counters). */
export type ChesslyMoves = Record<string, ChesslyMoveEntry[]>;

export interface ChesslyMarks {
  opportunities: string[];
  threats: string[];
}

export interface ChesslyComment {
  text: string;
  arrows: ChesslyMarks | null;
  highlights: ChesslyMarks | null;
}

/** Keyed by the FEN *after* the move the comment explains. */
export type ChesslyComments = Record<string, ChesslyComment[]>;

export const isReleased = (course: ChesslyCourse): boolean =>
  !(course.tags ?? []).some(t => t.trim().toLowerCase() === 'coming soon');

export const studyUrl = (courseId: string, chapterId: string, studyId: string): string =>
  `https://chessly.com/courses/${courseId}/chapters/${chapterId}/studies/${studyId}`;
