import type { Color } from '../shared/book';
import type { ActiveCourses, BookIndex, CourseGroup } from './bookIndex';

/** One position along a line. `san` is the move played *from* this position to the next step, if any. */
export interface LineStep {
  key: string;
  turn: Color;
  fullmoves: number;
  san?: string;
}

export interface Deviation {
  /** Index of the step the off-book move was played from. */
  index: number;
  side: Color;
  played: string;
  /** "9." / "9..." */
  number: string;
  /** What the active courses have at that position instead. */
  expected: CourseGroup[];
}

export type BookStatus =
  | { kind: 'in-book' }
  /** The current position isn't in the book and never was along this line. */
  | { kind: 'never' }
  /** A course line ended at `index` and play continued beyond it. */
  | { kind: 'line-ended'; index: number; number: string }
  | { kind: 'left'; deviation: Deviation };

const numberOf = (s: LineStep) => `${s.fullmoves}${s.turn === 'white' ? '.' : '...'}`;

function deviationAt(steps: LineStep[], i: number, index: BookIndex, active: ActiveCourses): Deviation {
  const s = steps[i];
  return { index: i, side: s.turn, played: s.san ?? '', number: numberOf(s), expected: index.candidates(s.key, s.turn, active) };
}

/**
 * Where the line to the current position (last step) left the book.
 *
 * Membership is by position, so a line that left the book and later
 * transposed back into it counts as in book again.
 */
export function bookStatus(steps: LineStep[], index: BookIndex, active: ActiveCourses): BookStatus {
  const last = steps.length - 1;
  if (last < 0 || index.inBook(steps[last].key, active)) return { kind: 'in-book' };
  for (let i = last - 1; i >= 0; i--) {
    if (!index.inBook(steps[i].key, active)) continue;
    return index.bookNexts(steps[i].key, active).size
      ? { kind: 'left', deviation: deviationAt(steps, i, index, active) }
      : { kind: 'line-ended', index: i, number: numberOf(steps[i]) };
  }
  return { kind: 'never' };
}

/**
 * Game check: for each side, the first move played from a position where the
 * active courses had a move, that isn't one of those moves.
 */
export function firstDeviations(steps: LineStep[], index: BookIndex, active: ActiveCourses): Partial<Record<Color, Deviation>> {
  const out: Partial<Record<Color, Deviation>> = {};
  for (let i = 0; i + 1 < steps.length; i++) {
    const s = steps[i];
    if (out[s.turn]) continue;
    const nexts = index.bookNexts(s.key, active);
    if (nexts.size && !nexts.has(steps[i + 1].key)) out[s.turn] = deviationAt(steps, i, index, active);
    if (out.white && out.black) break;
  }
  return out;
}
