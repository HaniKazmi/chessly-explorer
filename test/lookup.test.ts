import { describe, expect, it } from 'vitest';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import type { NormalMove } from 'chessops/types';
import { BookIndex, lineName } from '../src/lib/bookIndex';
import { arrowSquares, positionFromFen, positionKey, resolveBookMove } from '../src/lib/chess';
import { bookStatus, firstDeviations, type LineStep } from '../src/lib/deviation';
import { buildFakeBook } from './fixtures/chessly';

const index = new BookIndex(buildFakeBook());
const all = undefined;
const only = (...ids: string[]) => new Set(ids);

/** Steps for a SAN line from the initial position (or a FEN). */
function line(sans: string[], fen?: string): LineStep[] {
  const pos = fen ? positionFromFen(fen)! : Chess.default();
  const steps: LineStep[] = [];
  for (const san of sans) {
    steps.push({ key: positionKey(pos), turn: pos.turn, fullmoves: pos.fullmoves, san });
    pos.play(parseSan(pos, san)!);
  }
  steps.push({ key: positionKey(pos), turn: pos.turn, fullmoves: pos.fullmoves });
  return steps;
}
const keyAfter = (sans: string[]) => line(sans).at(-1)!.key;

describe('lookup', () => {
  it('finds candidates for a position set up by hand (no move history)', () => {
    // Same position as 1.e4 e5 2.Nf3 Nc6, but entered as a FEN at move 1.
    const pos = positionFromFen('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 1')!;
    const groups = index.candidates(positionKey(pos), pos.turn, all);
    expect(groups.map(g => [g.course.id, g.mine, g.candidates.map(c => c.san)])).toEqual([
      ['course-a', true, ['Bc4']],
      ['course-b', true, ['Bb5']],
      ['course-c', false, ['Bc4']],
    ]);
  });

  it("explains the course side's move with the comment at the current position, preferring the same studies", () => {
    const [a] = index.candidates(keyAfter(['e4', 'e5', 'Nf3', 'Nc6']), 'white', only('course-a'));
    const bc4 = a.candidates[0];
    expect(bc4.studies.map(s => s.study.name)).toEqual(['Giuoco Fake', 'Knight First']);
    expect(bc4.comments.map(c => c.text)).toEqual(['FAKE COMMENT A1: the bishop will look at f7.\n\nSecond fake paragraph.', 'FAKE COMMENT A4: back in the main line.']);
    expect(bc4.studies[0].url).toBe('https://chessly.com/courses/course-a/chapters/ch-a1/studies/st-a1');
  });

  it("explains the opponent's reply with the comment at the position it leads to", () => {
    const [a] = index.candidates(keyAfter(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']), 'black', only('course-a'));
    expect(a.mine).toBe(false);
    expect(a.candidates[0].san).toBe('Bc5');
    expect(a.candidates[0].comments.map(c => c.text)).toEqual(['FAKE COMMENT A2: opponent mirrors with Bc5; c3 prepares d4.']);
  });

  it('groups disagreeing courses separately and marks whose move it is', () => {
    const groups = index.candidates(keyAfter(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']), 'black', all);
    expect(groups.map(g => [g.course.id, g.mine, g.candidates.map(c => c.san)])).toEqual([
      ['course-a', false, ['Bc5']],
      ['course-c', true, ['Nf6']],
    ]);
  });

  it('honours the repertoire filter', () => {
    expect(index.candidates(keyAfter(['e4', 'e5', 'Nf3', 'Nc6']), 'white', only('course-b')).map(g => g.course.id)).toEqual(['course-b']);
    expect(index.candidates(keyAfter(['e4', 'e5', 'Nf3', 'Nc6']), 'white', only())).toEqual([]);
    expect(index.comments(keyAfter(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']), only('course-b'))).toEqual([]);
    expect(index.comments(keyAfter(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']), only('course-c')).map(c => c.text)).toEqual(['FAKE COMMENT C1: counterattack e4.']);
  });

  it('lists every study containing a transposed position', () => {
    const viaKnight = keyAfter(['Nf3', 'Nc6', 'e4', 'e5']);
    expect(viaKnight).toBe(keyAfter(['e4', 'e5', 'Nf3', 'Nc6']));
    expect(index.studiesAt(viaKnight).map(s => s.study.id)).toEqual(['st-a1', 'st-a2', 'st-b1', 'st-c1']);
    // Leaf positions count via the move leading into them.
    expect(index.studiesAt(keyAfter(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4'])).map(s => s.study.id)).toEqual(['st-b1']);
  });

  it('matches the en-passant position only with a legal ep square', () => {
    const afterD5 = keyAfter(['e4', 'Nf6', 'e5', 'd5']);
    expect(afterD5.endsWith(' d6')).toBe(true);
    expect(index.candidates(afterD5, 'white', all)[0].candidates[0].san).toBe('exd6');
  });

  it('resolves book moves to playable moves, including by resulting position', () => {
    const pos = positionFromFen('rnbqkb1r/ppp1pppp/5n2/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3')!;
    const next = index.get(positionKey(pos))!.moves!.exd6.next;
    expect(resolveBookMove(pos, 'exd6', next)).toBeDefined();
    // Bogus SAN still resolves via `next`.
    const m = resolveBookMove(pos, 'e5xd6 e.p.', next)!;
    expect(m).toBeDefined();
    const after = pos.clone();
    after.play(m);
    expect(positionKey(after)).toBe(next);
  });

  it('draws castling arrows to the king destination', () => {
    const pos = positionFromFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')!;
    expect(arrowSquares(pos, parseSan(pos, 'O-O') as NormalMove)).toEqual(['e1', 'g1']);
    expect(arrowSquares(pos, parseSan(pos, 'O-O-O') as NormalMove)).toEqual(['e1', 'c1']);
  });
});

describe('out of book', () => {
  it('is in book along a course line, including after a transposition', () => {
    expect(bookStatus(line(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5']), index, all)).toEqual({ kind: 'in-book' });
    expect(bookStatus(line(['Nf3', 'Nc6', 'e4', 'e5', 'Bc4', 'Bc5', 'c3']), index, all)).toEqual({ kind: 'in-book' });
  });

  it('reports my deviation with what the course plays', () => {
    const st = bookStatus(line(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'd3']), index, only('course-a'));
    expect(st.kind).toBe('left');
    if (st.kind !== 'left') return;
    expect(st.deviation).toMatchObject({ index: 6, side: 'white', played: 'd3', number: '4.' });
    expect(st.deviation.expected[0].mine).toBe(true);
    expect(st.deviation.expected[0].candidates.map(c => [c.san, c.studies[0].study.name])).toEqual([['c3', 'Giuoco Fake']]);
  });

  it("reports the opponent's deviation too", () => {
    const st = bookStatus(line(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'h6', 'd3']), index, only('course-a'));
    expect(st.kind).toBe('left');
    if (st.kind !== 'left') return;
    expect(st.deviation).toMatchObject({ index: 5, side: 'black', played: 'h6', number: '3...' });
    expect(st.deviation.expected[0].mine).toBe(false);
    expect(st.deviation.expected[0].candidates.map(c => c.san)).toEqual(['Bc5']);
  });

  it('distinguishes a line that ended from a deviation, and positions never in book', () => {
    expect(bookStatus(line(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6']), index, all)).toEqual({ kind: 'line-ended', index: 7, number: '4...' });
    expect(bookStatus(line(['a3', 'a6']), index, all).kind).toBe('left');
    expect(bookStatus(line([], '4k3/8/8/8/8/8/8/4K3 w - - 0 1'), index, all)).toEqual({ kind: 'never' });
  });

  it('game check finds the first deviation for each side', () => {
    const devs = firstDeviations(line(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'd3', 'Be7']), index, only('course-a', 'course-c'));
    // Black's Nf6 is in course C; White's 4.d3 leaves course C's 4.Ng5.
    expect(devs.black).toBeUndefined();
    expect(devs.white).toMatchObject({ played: 'd3', number: '4.' });
    expect(devs.white!.expected.map(g => g.candidates.map(c => c.san))).toEqual([['Ng5']]);

    const onlyA = firstDeviations(line(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'd3', 'Be7']), index, only('course-a'));
    expect(onlyA.black).toMatchObject({ played: 'Nf6', number: '3...' });
    expect(onlyA.white).toBeUndefined();
  });
});

describe('bestStudies', () => {
  const keys = (sans: string[]) => line(sans).map(s => s.key);
  const best = (sans: string[], active?: ReadonlySet<string>) => index.bestStudies(keys(sans), active).map(r => r.study.name);
  const named = (sans: string[], active?: ReadonlySet<string>) => lineName(index.bestStudies(keys(sans), active));

  it('finds the studies that teach most of a line', () => {
    expect(best(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5'])).toEqual(['Fake Two Knights']);
    expect(best(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'])).toEqual(['Fake Ruy']);
    // Equally good matches all count, in course order.
    expect(best(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'])).toEqual(['Giuoco Fake', 'Fake Two Knights']);
    // Only the active courses count.
    expect(best(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5'], only('course-a'))).toEqual(['Giuoco Fake']);
  });

  it('follows the moves played, not just the positions reached', () => {
    // Transposes into the main line, but this move order is its own study's.
    expect(best(['Nf3', 'Nc6', 'e4', 'e5', 'Bc4'])).toEqual(['Knight First']);
  });

  it('finds nothing after one shared move, or none', () => {
    expect(best(['e4', 'c5', 'Nf3'])).toEqual([]);
    expect(best(['d4', 'd5'])).toEqual([]);
    expect(best([])).toEqual([]);
  });

  it('keeps matching a line that leaves the book', () => {
    expect(best(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'd3', 'Nf6'])).toEqual(['Giuoco Fake']);
  });

  it('names a line by course and chapter, when the matches agree on them', () => {
    expect(named(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'])).toBe('Fake Italian › Main Line');
    expect(named(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'])).toBe('Fake Spanish (White) › Main');
    // Two courses teach this equally: neither names it.
    expect(named(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'])).toBeUndefined();
    expect(named(['e4', 'c5'])).toBeUndefined();
  });

  it('prefers the courses for the side being analysed', () => {
    const tie = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'];
    expect(lineName(index.bestStudies(keys(tie), all), 'white')).toBe('Fake Italian › Main Line');
    expect(lineName(index.bestStudies(keys(tie), all), 'black')).toBe('Fake Two Knights (Black) › Against Bc4');
    // With no course for that side among the matches, they all count.
    expect(lineName(index.bestStudies(keys(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']), all), 'black')).toBe('Fake Spanish (White) › Main');
  });

  it('drops Chessly’s chapter numbers, and the chapter when matches differ on it', () => {
    const ref = (chapter: string, id = chapter) => ({ ...index.study(0), chapter: { ...index.study(0).chapter, id, name: chapter } });
    expect(lineName([ref('Chapter 12: The Max Lange')])).toBe('Fake Italian › The Max Lange');
    expect(lineName([ref('Chapter 1: A'), ref('Chapter 2: B')])).toBe('Fake Italian');
  });
});
