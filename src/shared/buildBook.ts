import {
  BOOK_FORMAT,
  BOOK_VERSION,
  type Book,
  type BookComment,
  type BookCourse,
  type BookMove,
  type BookPosition,
  type BookStudy,
} from './book';
import type { ChesslyComments, ChesslyCourse, ChesslyCourseTree, ChesslyMarks, ChesslyMoves } from './chesslyApi';
import { tryNormalizeFen } from './fen';

interface MoveAcc {
  next: string;
  src: Set<number>;
}

interface CommentAcc {
  comment: Omit<BookComment, 'src'>;
  src: Set<number>;
}

interface PositionAcc {
  moves: Map<string, MoveAcc>;
  comments: Map<string, CommentAcc>;
}

/** Chessly may write `0-0` or trailing annotation glyphs; chessops' parseSan accepts neither. */
export const cleanSan = (san: string): string => san.trim().replace(/[!?]+$/, '').replace(/^0-0(-0)?/, m => m.replace(/0/g, 'O'));

const cleanMarks = (marks: ChesslyMarks | null | undefined): ChesslyMarks | undefined => {
  if (!marks) return undefined;
  const opportunities = (marks.opportunities ?? []).filter(Boolean);
  const threats = (marks.threats ?? []).filter(Boolean);
  return opportunities.length || threats.length ? { opportunities, threats } : undefined;
};

/**
 * Merges per-study move and comment maps into one position-keyed book.
 *
 * Chessly lists a move once per variation passing through a position, so moves
 * are deduplicated by SAN; identical comments shown by several studies at the
 * same position are stored once with all their sources.
 */
export class BookBuilder {
  private courses: BookCourse[] = [];
  private studies: BookStudy[] = [];
  private studyIndex = new Map<string, number>();
  private positions = new Map<string, PositionAcc>();
  // Each FEN recurs once per variation; normalizing goes through full chessops
  // move generation, so caching keeps big exports fast.
  private normCache = new Map<string, string | undefined>();
  readonly warnings: string[] = [];

  addCourse(course: ChesslyCourse, tree: ChesslyCourseTree): void {
    const chapters = [...tree.chapters].sort((a, b) => a.index - b.index);
    this.courses.push({
      id: course.id,
      name: course.name,
      ...(course.shortName ? { shortName: course.shortName } : {}),
      color: course.color === 'B' ? 'black' : 'white',
      chapters: chapters.map(ch => ({
        id: ch.id,
        name: ch.name,
        index: ch.index,
        studies: [...ch.studies]
          .sort((a, b) => a.index - b.index)
          .map(st => this.registerStudy(course.id, ch.id, st.id, st.name, st.index)),
      })),
    });
  }

  private registerStudy(courseId: string, chapterId: string, id: string, name: string, index: number): number {
    const key = `${courseId}/${id}`;
    const existing = this.studyIndex.get(key);
    if (existing !== undefined) return existing;
    const idx = this.studies.length;
    this.studies.push({ id, name, index, courseId, chapterId });
    this.studyIndex.set(key, idx);
    return idx;
  }

  /** Adds one study's data. The course must have been added first. */
  addStudy(courseId: string, studyId: string, moves: ChesslyMoves, comments: ChesslyComments): void {
    const src = this.studyIndex.get(`${courseId}/${studyId}`);
    if (src === undefined) throw new Error(`Study ${studyId} was not registered via addCourse`);

    for (const [fen, entries] of Object.entries(moves ?? {})) {
      const key = this.norm(fen);
      if (!key || !Array.isArray(entries)) continue;
      for (const entry of entries) {
        const next = entry?.nextFen && this.norm(entry.nextFen);
        if (!next || !entry.san) continue;
        const san = cleanSan(entry.san);
        const pos = this.position(key);
        const acc = pos.moves.get(san);
        if (!acc) pos.moves.set(san, { next, src: new Set([src]) });
        else {
          if (acc.next !== next) this.warnings.push(`${san} from ${key} leads to two different positions`);
          acc.src.add(src);
        }
      }
    }

    for (const [fen, list] of Object.entries(comments ?? {})) {
      const key = this.norm(fen);
      if (!key || !Array.isArray(list)) continue;
      for (const c of list) {
        const text = (c?.text ?? '').trim();
        const arrows = cleanMarks(c?.arrows);
        const highlights = cleanMarks(c?.highlights);
        if (!text && !arrows && !highlights) continue;
        const comment: Omit<BookComment, 'src'> = { text, ...(arrows ? { arrows } : {}), ...(highlights ? { highlights } : {}) };
        const dedupeKey = JSON.stringify(comment);
        const pos = this.position(key);
        const acc = pos.comments.get(dedupeKey);
        if (acc) acc.src.add(src);
        else pos.comments.set(dedupeKey, { comment, src: new Set([src]) });
      }
    }
  }

  private norm(fen: string): string | undefined {
    if (this.normCache.has(fen)) return this.normCache.get(fen);
    const key = tryNormalizeFen(fen);
    if (!key) this.warnings.push(`Skipped unparseable FEN: ${fen}`);
    this.normCache.set(fen, key);
    return key;
  }

  private position(key: string): PositionAcc {
    let pos = this.positions.get(key);
    if (!pos) {
      pos = { moves: new Map(), comments: new Map() };
      this.positions.set(key, pos);
    }
    return pos;
  }

  build(exportedAt: Date = new Date()): Book {
    const sorted = (s: Set<number>) => [...s].sort((a, b) => a - b);
    const positions: Record<string, BookPosition> = {};
    for (const [key, acc] of this.positions) {
      const out: BookPosition = {};
      if (acc.moves.size) {
        const moves: Record<string, BookMove> = {};
        for (const [san, m] of acc.moves) moves[san] = { next: m.next, src: sorted(m.src) };
        out.moves = moves;
      }
      if (acc.comments.size) out.comments = [...acc.comments.values()].map(c => ({ ...c.comment, src: sorted(c.src) }));
      positions[key] = out;
    }
    return {
      format: BOOK_FORMAT,
      version: BOOK_VERSION,
      exportedAt: exportedAt.toISOString(),
      courses: this.courses,
      studies: this.studies,
      positions,
    };
  }
}
