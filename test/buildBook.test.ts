import { describe, expect, it } from 'vitest';
import { BookBuilder, cleanSan } from '../src/shared/buildBook';
import { validateBook } from '../src/shared/book';
import { normalizeFen } from '../src/shared/fen';
import { buildFakeBook, courseTree, fakeCourses, studyData } from './fixtures/chessly';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
// After 1.e4 e5 2.Nf3 Nc6 — reached by course A's two move orders.
const AFTER_NC6 = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq -';

describe('BookBuilder', () => {
  const book = buildFakeBook();
  const studyIdx = (id: string) => book.studies.findIndex(s => s.id === id);

  it('produces a valid book with course metadata', () => {
    expect(validateBook(JSON.parse(JSON.stringify(book)))).toBeUndefined();
    expect(book.exportedAt).toBe('2026-01-02T03:04:05.000Z');
    expect(book.courses.map(c => [c.id, c.color])).toEqual([
      ['course-a', 'white'],
      ['course-b', 'white'],
      ['course-c', 'black'],
    ]);
    const a = book.courses[0];
    expect(a.chapters.map(c => c.name)).toEqual(['Main Line', 'Move Orders', 'Sidelines']);
    expect(book.studies[a.chapters[1].studies[0]]).toMatchObject({ id: 'st-a2', courseId: 'course-a', chapterId: 'ch-a2' });
  });

  it('dedupes a move repeated once per variation and merges sources across studies and courses', () => {
    const e4 = book.positions[START].moves!.e4;
    // Variations: two in st-a1, one in st-a3, st-b1, st-c1.
    expect(e4.src).toEqual(['st-a1', 'st-a3', 'st-b1', 'st-c1'].map(studyIdx).sort((a, b) => a - b));
    expect(Object.keys(book.positions[START].moves!).sort()).toEqual(['Nf3', 'e4']);
  });

  it('merges positions reached by different move orders (with Chessly ep squares) under one key', () => {
    const moves = book.positions[AFTER_NC6].moves!;
    expect(Object.keys(moves).sort()).toEqual(['Bb5', 'Bc4']);
    // Course C (Black) also covers 3.Bc4 as the opponent's move.
    expect(moves.Bc4.src).toEqual([studyIdx('st-a1'), studyIdx('st-a2'), studyIdx('st-c1')]);
    expect(moves.Bb5.src).toEqual([studyIdx('st-b1')]);
  });

  it('keys positions after double pushes without the ep square unless it is legal', () => {
    const keys = Object.keys(book.positions);
    expect(keys.every(k => k.split(' ').length === 4)).toBe(true);
    expect(keys).toContain('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -');
    expect(keys).toContain('rnbqkb1r/ppp1pppp/5n2/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6');
    expect(book.positions['rnbqkb1r/ppp1pppp/5n2/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6'].moves!.exd6).toBeDefined();
  });

  it('stores comments under the position Chessly keys them by, merged across transpositions, with marks and sources', () => {
    // Reached as 1.e4 e5 2.Nf3 Nc6 (st-a1, st-b1) and as 1.Nf3 Nc6 2.e4 e5 (st-a2).
    const beforeMove3 = book.positions['r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq -'];
    expect(beforeMove3.comments).toEqual([
      {
        text: 'FAKE COMMENT A1: the bishop will look at f7.\n\nSecond fake paragraph.',
        arrows: { opportunities: ['f1-c4'], threats: [] },
        highlights: { opportunities: ['f7'], threats: [] },
        src: [studyIdx('st-a1')],
      },
      { text: 'FAKE COMMENT A4: back in the main line.', src: [studyIdx('st-a2')] },
      { text: 'FAKE COMMENT B1: pin-ish pressure on c6.', src: [studyIdx('st-b1')] },
    ]);
  });

  it('dedupes identical comments from different studies', () => {
    const b = new BookBuilder();
    const fc = fakeCourses[1];
    b.addCourse(fc.course, {
      id: fc.course.id,
      chapters: [{ id: 'x', name: 'X', index: 0, studies: [{ id: 's1', name: 'S1', index: 0 }, { id: 's2', name: 'S2', index: 1 }] }],
    });
    const data = studyData(fc.chapters[0].studies[0]);
    b.addStudy(fc.course.id, 's1', data.moves, data.comments);
    b.addStudy(fc.course.id, 's2', data.moves, data.comments);
    const out = b.build();
    const commented = Object.values(out.positions).find(p => p.comments)!;
    expect(commented.comments).toHaveLength(1);
    expect(commented.comments![0].src).toEqual([0, 1]);
  });

  it('records next as a normalized key', () => {
    expect(book.positions[START].moves!.e4.next).toBe(normalizeFen('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1'));
  });

  it('skips unparseable FENs with a warning instead of failing', () => {
    const b = new BookBuilder();
    const fc = fakeCourses[1];
    b.addCourse(fc.course, courseTree(fc));
    b.addStudy(fc.course.id, 'st-b1', { 'garbage fen': [{ fen: 'garbage fen', nextFen: 'x', san: 'e4' }] }, {});
    expect(Object.keys(b.build().positions)).toHaveLength(0);
    expect(b.warnings.length).toBeGreaterThan(0);
  });

  it('cleans SAN variants that chessops would not parse', () => {
    expect(cleanSan('0-0')).toBe('O-O');
    expect(cleanSan('0-0-0+')).toBe('O-O-O+');
    expect(cleanSan('Nf3!?')).toBe('Nf3');
  });
});
