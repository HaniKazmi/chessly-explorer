import type { Book, BookChapter, BookComment, BookCourse, BookPosition, BookStudy, Color } from '../shared/book';
import type { ChesslyMarks } from '../shared/chesslyApi';
import { studyUrl } from '../shared/chesslyApi';

export interface StudyRef {
  idx: number;
  study: BookStudy;
  course: BookCourse;
  chapter: BookChapter;
  url: string;
}

export interface CommentView {
  text: string;
  arrows?: ChesslyMarks;
  highlights?: ChesslyMarks;
  studies: StudyRef[];
}

export interface Candidate {
  san: string;
  /** Normalized key of the resulting position. */
  next: string;
  course: BookCourse;
  /** Studies of `course` that teach this move here. */
  studies: StudyRef[];
  /**
   * Explanation, from the same studies where possible: for the course side's
   * moves the comments at the current position, for opponent replies the
   * comments at the resulting position.
   */
  comments: CommentView[];
}

export interface CourseGroup {
  course: BookCourse;
  /** The course's side is to move: these are moves the user is meant to play. */
  mine: boolean;
  candidates: Candidate[];
}

const chapterTitle = (name: string) => name.replace(/^chapter\s*\d+\s*[:.\-–—]\s*/i, '');

/**
 * A short name for the line that studies (equally good matches, see
 * bestStudies) teach: their course and chapter. Study names alone ("Study 1:
 * Black Plays 7...Nxe4") say little out of context, and Chessly numbers every
 * chapter ("Chapter 1: The c3 and d4 Italian"). Matches from the courses for
 * `side`, the side being analysed, come first: a line is often taught both by
 * a White course and by the Black course facing it. Matches from different
 * chapters of a course give the course alone; from different courses, nothing.
 */
export function lineName(refs: StudyRef[], side?: Color): string | undefined {
  const mine = refs.filter(r => r.course.color === side);
  if (mine.length) refs = mine;
  const [first] = refs;
  if (!first || refs.some(r => r.course.id !== first.course.id)) return undefined;
  const course = first.course.shortName || first.course.name;
  return refs.every(r => r.chapter.id === first.chapter.id) ? `${course} › ${chapterTitle(first.chapter.name)}` : course;
}

/** `undefined` means every course is active. */
export type ActiveCourses = ReadonlySet<string> | undefined;

const isActive = (active: ActiveCourses, courseId: string) => !active || active.has(courseId);

/** Read-side view over an imported book: resolves study indices and groups by course. */
export class BookIndex {
  private refs: StudyRef[];
  private courseOrder = new Map<string, number>();
  private incoming?: Map<string, Set<number>>;

  constructor(readonly book: Book) {
    const courses = new Map(book.courses.map(c => [c.id, c]));
    book.courses.forEach((c, i) => this.courseOrder.set(c.id, i));
    this.refs = book.studies.map((study, idx) => {
      const course = courses.get(study.courseId)!;
      const chapter = course.chapters.find(ch => ch.id === study.chapterId)!;
      return { idx, study, course, chapter, url: studyUrl(course.id, chapter.id, study.id) };
    });
  }

  get courses(): BookCourse[] {
    return this.book.courses;
  }

  study(idx: number): StudyRef {
    return this.refs[idx];
  }

  get(key: string): BookPosition | undefined {
    return Object.prototype.hasOwnProperty.call(this.book.positions, key) ? this.book.positions[key] : undefined;
  }

  private refsIn(src: number[], active: ActiveCourses): StudyRef[] {
    return src.map(i => this.refs[i]).filter(r => r && isActive(active, r.course.id));
  }

  private view(c: BookComment, studies: StudyRef[]): CommentView {
    return { text: c.text, arrows: c.arrows, highlights: c.highlights, studies };
  }

  /** Comments at a position (explaining the move that led there) from active courses. */
  comments(key: string, active: ActiveCourses): CommentView[] {
    return (this.get(key)?.comments ?? []).flatMap(c => {
      const studies = this.refsIn(c.src, active);
      return studies.length ? [this.view(c, studies)] : [];
    });
  }

  /** Book moves from a position, grouped by course (courses may disagree), in book order. */
  candidates(key: string, turn: Color, active: ActiveCourses): CourseGroup[] {
    const moves = this.get(key)?.moves;
    if (!moves) return [];
    const groups = new Map<string, CourseGroup>();
    for (const [san, m] of Object.entries(moves)) {
      const byCourse = new Map<string, StudyRef[]>();
      for (const ref of this.refsIn(m.src, active)) {
        const list = byCourse.get(ref.course.id) ?? [];
        list.push(ref);
        byCourse.set(ref.course.id, list);
      }
      for (const [courseId, studies] of byCourse) {
        let g = groups.get(courseId);
        if (!g) {
          const course = studies[0].course;
          g = { course, mine: course.color === turn, candidates: [] };
          groups.set(courseId, g);
        }
        // Chessly comments while it's the course side's turn: the comment at a
        // position explains the opponent's last move and what to play now. All
        // 13,528 of the course side's moves in a full export have a comment at the
        // position before the move; only 23% have one after it. So the course
        // side's moves are explained by the comment here, and the opponent's
        // replies by the comment at the position they lead to.
        const at = g.mine ? key : m.next;
        g.candidates.push({ san, next: m.next, course: g.course, studies, comments: this.explain(at, courseId, studies) });
      }
    }
    // Earlier chapters/studies first: courses put their main line first.
    const firstStudy = (c: Candidate) => Math.min(...c.studies.map(s => s.idx));
    const out = [...groups.values()].sort((a, b) => this.courseOrder.get(a.course.id)! - this.courseOrder.get(b.course.id)!);
    for (const g of out) g.candidates.sort((a, b) => firstStudy(a) - firstStudy(b));
    return out;
  }

  private explain(at: string, courseId: string, studies: StudyRef[]): CommentView[] {
    const all = this.get(at)?.comments ?? [];
    const own = new Set(studies.map(s => s.idx));
    const pick = (pred: (r: StudyRef) => boolean) =>
      all.flatMap(c => {
        const refs = c.src.map(i => this.refs[i]).filter(r => r && pred(r));
        return refs.length ? [this.view(c, refs)] : [];
      });
    const same = pick(r => own.has(r.idx));
    return same.length ? same : pick(r => r.course.id === courseId);
  }

  /** Every study whose lines contain this position (moves from it, comments at it, or moves into it). */
  studiesAt(key: string, active: ActiveCourses = undefined): StudyRef[] {
    const idxs = new Set<number>();
    const pos = this.get(key);
    for (const m of Object.values(pos?.moves ?? {})) m.src.forEach(i => idxs.add(i));
    for (const c of pos?.comments ?? []) c.src.forEach(i => idxs.add(i));
    this.incomingIndex().get(key)?.forEach(i => idxs.add(i));
    return this.refsIn([...idxs].sort((a, b) => a - b), active);
  }

  private incomingIndex(): Map<string, Set<number>> {
    if (!this.incoming) {
      this.incoming = new Map();
      for (const pos of Object.values(this.book.positions))
        for (const m of Object.values(pos.moves ?? {})) {
          let s = this.incoming.get(m.next);
          if (!s) this.incoming.set(m.next, (s = new Set()));
          m.src.forEach(i => s!.add(i));
        }
    }
    return this.incoming;
  }

  /**
   * The studies that best match a line (the keys of its positions, in order):
   * those teaching the longest unbroken run of its moves, at least `min` plies,
   * so a single shared first move like 1. e4 doesn't name a line that then goes
   * elsewhere. Of equally long runs the one further down the line counts. Every
   * study matching that well is returned, in course order.
   */
  bestStudies(keys: string[], active: ActiveCourses, min = 2): StudyRef[] {
    let runs = new Map<number, number>();
    let best: number[] = [];
    let bestLen = min - 1;
    for (let i = 0; i + 1 < keys.length; i++) {
      const next = new Map<number, number>();
      for (const m of Object.values(this.get(keys[i])?.moves ?? {})) {
        if (m.next !== keys[i + 1]) continue;
        for (const ref of this.refsIn(m.src, active)) next.set(ref.idx, (runs.get(ref.idx) ?? 0) + 1);
      }
      const longest = Math.max(0, ...next.values());
      if (longest >= bestLen && longest >= min) {
        bestLen = longest;
        best = [...next].filter(([, len]) => len === longest).map(([idx]) => idx);
      }
      runs = next;
    }
    return best.sort((a, b) => a - b).map(i => this.refs[i]);
  }

  inBook(key: string, active: ActiveCourses): boolean {
    return this.studiesAt(key, active).length > 0;
  }

  /** Keys of positions reachable by an active book move from `key`. */
  bookNexts(key: string, active: ActiveCourses): Set<string> {
    const out = new Set<string>();
    for (const m of Object.values(this.get(key)?.moves ?? {})) if (this.refsIn(m.src, active).length) out.add(m.next);
    return out;
  }
}
