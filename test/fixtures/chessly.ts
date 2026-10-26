// Synthetic Chessly API responses in the observed shapes. Course content and
// comments are obviously fake; no real Chessly material is used.
//
// FENs are generated rather than hand-written so they're correct by
// construction, but in Chessly's style: an en-passant square after *every*
// double pawn push, plus move counters.

import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { BookBuilder } from '../../src/shared/buildBook';
import type {
  ChesslyComment,
  ChesslyComments,
  ChesslyCourse,
  ChesslyCourseTree,
  ChesslyMoves,
} from '../../src/shared/chesslyApi';

/** FEN as Chessly writes it: chessops tracks the pushed-over square internally even when no capture is possible. */
const chesslyFen = (pos: Chess) => makeFen({ ...pos.toSetup(), epSquare: pos.epSquare });

export interface FakeStudy {
  id: string;
  name: string;
  /** Each line is one Chessly variation, from the initial position. */
  lines: string[][];
  /** Comment keyed by the SAN path that leads to the commented position, e.g. "e4 e5 Nf3". */
  comments?: Record<string, Partial<ChesslyComment>>;
}

export function studyData(study: FakeStudy): { moves: ChesslyMoves; comments: ChesslyComments } {
  const moves: ChesslyMoves = {};
  const comments: ChesslyComments = {};
  const pathFen = new Map<string, string>();
  study.lines.forEach((line, variationIndex) => {
    const pos = Chess.default();
    const path: string[] = [];
    for (const san of line) {
      const fen = chesslyFen(pos);
      const move = parseSan(pos, san);
      if (!move) throw new Error(`Fixture move ${san} illegal after ${path.join(' ')}`);
      pos.play(move);
      const nextFen = chesslyFen(pos);
      // Chessly repeats the entry once per variation passing through.
      (moves[fen] ??= []).push({ fen, nextFen, san, variationId: `${study.id}-v${variationIndex}`, variationIndex });
      path.push(san);
      pathFen.set(path.join(' '), nextFen);
    }
  });
  for (const [path, c] of Object.entries(study.comments ?? {})) {
    const fen = pathFen.get(path);
    if (!fen) throw new Error(`Fixture comment path not in study: ${path}`);
    comments[fen] = [{ text: c.text ?? '', arrows: c.arrows ?? null, highlights: c.highlights ?? null }];
  }
  return { moves, comments };
}

export interface FakeCourse {
  course: ChesslyCourse;
  chapters: { id: string; name: string; studies: FakeStudy[] }[];
}

export const fakeCourses: FakeCourse[] = [
  {
    course: { id: 'course-a', name: 'Fake Italian (White)', shortName: 'Fake Italian', color: 'W', tags: [] },
    chapters: [
      {
        id: 'ch-a1',
        name: 'Main Line',
        studies: [
          {
            id: 'st-a1',
            name: 'Giuoco Fake',
            lines: [
              // 5.d4 is a double push where en passant is NOT legal.
              ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd4', 'exd4', 'cxd4', 'Bb4+'],
              ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'd6', 'd4'],
            ],
            comments: {
              // Chessly comments at the course side's turn: the opponent's last
              // move and what to play now. A3 is the rarer comment at the
              // opponent's turn.
              'e4 e5 Nf3 Nc6': {
                text: 'FAKE COMMENT A1: the bishop will look at f7.\n\nSecond fake paragraph.',
                arrows: { opportunities: ['f1-c4'], threats: [] },
                highlights: { opportunities: ['f7'], threats: [] },
              },
              'e4 e5 Nf3 Nc6 Bc4 Bc5': {
                text: 'FAKE COMMENT A2: opponent mirrors with Bc5; c3 prepares d4.',
                arrows: { opportunities: ['d2-d4'], threats: ['c5-f2'] },
                highlights: null,
              },
              'e4 e5 Nf3 Nc6 Bc4 Bc5 c3': { text: 'FAKE COMMENT A3: c3 is on the board.' },
            },
          },
        ],
      },
      {
        id: 'ch-a2',
        name: 'Move Orders',
        studies: [
          {
            id: 'st-a2',
            name: 'Knight First',
            // Transposes to the Giuoco Fake line after 2...e5 (which Chessly
            // stores with ep square e6, not legal here).
            lines: [['Nf3', 'Nc6', 'e4', 'e5', 'Bc4']],
            comments: { 'Nf3 Nc6 e4 e5': { text: 'FAKE COMMENT A4: back in the main line.' } },
          },
        ],
      },
      {
        id: 'ch-a3',
        name: 'Sidelines',
        studies: [
          {
            id: 'st-a3',
            name: 'Fake Alekhine',
            // After 2...d5 en passant IS legal, so d6 must stay in the key.
            lines: [['e4', 'Nf6', 'e5', 'd5', 'exd6']],
            comments: { 'e4 Nf6 e5 d5': { text: 'FAKE COMMENT A5: capture en passant.' } },
          },
        ],
      },
    ],
  },
  {
    course: { id: 'course-b', name: 'Fake Spanish (White)', color: 'W', tags: ['New'] },
    chapters: [
      {
        id: 'ch-b1',
        name: 'Main',
        studies: [
          {
            id: 'st-b1',
            name: 'Fake Ruy',
            // Disagrees with course A at move 3 (Bb5 vs Bc4).
            lines: [['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4']],
            comments: { 'e4 e5 Nf3 Nc6': { text: 'FAKE COMMENT B1: pin-ish pressure on c6.' } },
          },
        ],
      },
    ],
  },
  {
    course: { id: 'course-c', name: 'Fake Two Knights (Black)', color: 'B', tags: [] },
    chapters: [
      {
        id: 'ch-c1',
        name: 'Against Bc4',
        studies: [
          {
            id: 'st-c1',
            name: 'Fake Two Knights',
            // Disagrees with course A's expected reply (Nf6 vs Bc5) after 3.Bc4.
            lines: [['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5', 'exd5', 'Na5']],
            comments: {
              'e4 e5 Nf3 Nc6 Bc4': { text: 'FAKE COMMENT C1: counterattack e4.', arrows: { opportunities: ['g8-f6'], threats: [] }, highlights: null },
              'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5': { text: 'FAKE COMMENT C2: White eyes f7.', arrows: { opportunities: [], threats: ['g5-f7'] }, highlights: { opportunities: [], threats: ['f7'] } },
            },
          },
        ],
      },
    ],
  },
  {
    course: { id: 'course-d', name: 'Fake Unreleased', color: 'B', tags: ['Coming soon'] },
    chapters: [],
  },
];

export function courseTree(fc: FakeCourse): ChesslyCourseTree {
  return {
    id: fc.course.id,
    chapters: fc.chapters.map((ch, i) => ({
      id: ch.id,
      name: ch.name,
      index: i,
      studies: ch.studies.map((st, j) => ({
        id: st.id,
        name: st.name,
        index: j,
        tiles: [
          { id: `${st.id}-t0`, kind: 'video', index: 0, required: false },
          { id: `${st.id}-t1`, kind: 'learn', index: 1, required: true },
        ],
      })),
    })),
  };
}

const API = 'https://cag.chessly.com/beta';

/** Map of URL → JSON body for every endpoint the exporter may call. */
export function fakeApi(): Map<string, unknown> {
  const routes = new Map<string, unknown>();
  routes.set(`${API}/openings/courses`, fakeCourses.map(fc => fc.course));
  for (const fc of fakeCourses) {
    routes.set(`${API}/openings/courses/${fc.course.id}/tree`, courseTree(fc));
    for (const ch of fc.chapters)
      for (const st of ch.studies) {
        const { moves, comments } = studyData(st);
        routes.set(`${API}/openings/courses/studies/${st.id}/moves`, moves);
        routes.set(`${API}/openings/courses/studies/${st.id}/comments`, comments);
      }
  }
  return routes;
}

/** fetch stand-in serving fakeApi(); records requests and enforces cookie auth like Chessly. */
export function mockFetch(routes = fakeApi()) {
  const calls: string[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const fn = async (url: string, init?: RequestInit): Promise<Response> => {
    calls.push(url);
    inFlight++;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise(r => setTimeout(r, 1));
    inFlight--;
    if (init?.credentials !== 'include') return new Response('unauthorized', { status: 401 });
    if (!routes.has(url)) return new Response('not found', { status: 404 });
    return new Response(JSON.stringify(routes.get(url)), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return { fn, calls, get maxInFlight() { return maxInFlight; } };
}

/** The book built from all released fake courses, as the exporter would produce it. */
export function buildFakeBook() {
  const b = new BookBuilder();
  for (const fc of fakeCourses.filter(fc => !fc.course.tags?.includes('Coming soon'))) {
    b.addCourse(fc.course, courseTree(fc));
    for (const ch of fc.chapters)
      for (const st of ch.studies) {
        const { moves, comments } = studyData(st);
        b.addStudy(fc.course.id, st.id, moves, comments);
      }
  }
  return b.build(new Date('2026-01-02T03:04:05Z'));
}
