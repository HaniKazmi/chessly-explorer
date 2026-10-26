import { describe, expect, it } from 'vitest';
import { parseSan } from 'chessops/san';
import type { NormalMove } from 'chessops/types';
import { positionFromFen } from '../src/lib/chess';
import { castlingAvailable, editorStateFromFen, epCandidates, boardOf, validateEditor, editorFen } from '../src/lib/editorSetup';
import { importText } from '../src/lib/importText';
import { addMove, deleteNode, lineThrough, mainlineFrom, newTree, pathTo, promote, type GameTree } from '../src/lib/tree';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function playSan(tree: GameTree, at: string, san: string) {
  const pos = positionFromFen(tree.nodes[at].fen)!;
  return addMove(tree, at, pos, parseSan(pos, san) as NormalMove);
}

describe('move tree', () => {
  it('adds variations instead of overwriting and reuses existing moves', () => {
    let t = newTree(START);
    let r = playSan(t, t.root, 'e4');
    t = r.tree;
    const e4 = r.id;
    r = playSan(t, t.root, 'd4');
    t = r.tree;
    const d4 = r.id;
    expect(t.nodes[t.root].children).toEqual([e4, d4]);
    expect(playSan(t, t.root, 'e4').id).toBe(e4);
    r = playSan(t, e4, 'c5');
    t = r.tree;
    expect(pathTo(t, r.id).map(n => n.san)).toEqual([null, 'e4', 'c5']);
    expect(mainlineFrom(t, t.root).map(n => n.san)).toEqual([null, 'e4', 'c5']);
    expect(lineThrough(t, d4).map(n => n.san)).toEqual([null, 'd4']);
    expect(t.nodes[r.id]).toMatchObject({ color: 'black', number: 1 });

    const promoted = promote(t, d4);
    expect(promoted.nodes[t.root].children).toEqual([d4, e4]);
    const deleted = deleteNode(t, e4);
    expect(deleted.nodes[t.root].children).toEqual([d4]);
    expect(deleted.nodes[r.id]).toBeUndefined();
  });
});

describe('importText', () => {
  it('imports a FEN', () => {
    const r = importText('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3');
    expect(r.ok && r.kind).toBe('fen');
  });

  it('reports why a FEN is illegal', () => {
    const r = importText('8/8/8/8/8/8/8/4K3 w - - 0 1');
    expect(r).toEqual({ ok: false, error: 'Each side needs exactly one king.' });
  });

  it('imports a bare move list', () => {
    const r = importText('1. e4 e5 2. Nf3 Nc6 3. Bc4');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(mainlineFrom(r.tree, r.tree.root).map(n => n.san)).toEqual([null, 'e4', 'e5', 'Nf3', 'Nc6', 'Bc4']);
  });

  it('imports PGN with headers, comments, nested variations and a FEN header', () => {
    const r = importText(`[Event "Fake"]
[White "A"]
[Black "B"]

1. e4 {fake comment} e5 (1... c5 2. Nf3 (2. c3) d6) 2. Nf3 Nc6 *`);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const root = r.tree.nodes[r.tree.root];
    const e4 = r.tree.nodes[root.children[0]];
    expect(e4.children.map(c => r.tree.nodes[c].san)).toEqual(['e5', 'c5']);
    const c5 = r.tree.nodes[e4.children[1]];
    expect(c5.children.map(c => r.tree.nodes[c].san)).toEqual(['Nf3', 'c3']);

    const fromFen = importText(`[SetUp "1"]
[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 40"]

40. e4 Kd7`);
    expect(fromFen.ok && mainlineFrom(fromFen.tree, fromFen.tree.root).at(-1)!.number).toBe(40);
  });

  it('reports illegal moves', () => {
    const r = importText('1. e4 e5 2. Ke3');
    expect(r).toEqual({ ok: false, error: 'Illegal move "Ke3" after e4 e5.' });
  });
});

describe('editor setup', () => {
  it('infers castling rights from king and rook squares, with overrides', () => {
    const s = editorStateFromFen('r3k3/8/8/8/8/8/8/R3K2R w - - 0 1');
    expect(castlingAvailable(boardOf(s)!)).toEqual({ K: true, Q: true, k: false, q: true });
    // Coming from a FEN without rights, they stay off until toggled.
    expect(editorFen(s)).toBe('r3k3/8/8/8/8/8/8/R3K2R w - - 0 1');
    expect(editorFen({ ...s, castlingOff: ['K'] })).toBe('r3k3/8/8/8/8/8/8/R3K2R w Qq - 0 1');
  });

  it('offers en-passant squares only behind a pawn that could have double-pushed', () => {
    const s = editorStateFromFen('4k3/8/8/1pP5/8/8/8/4K3 w - - 0 1');
    expect(epCandidates(boardOf(s)!, 'white')).toEqual(['b6']);
    expect(editorFen({ ...s, ep: 'b6' })).toBe('4k3/8/8/1pP5/8/8/8/4K3 w - b6 0 1');
    // A square that isn't a candidate is ignored.
    expect(editorFen({ ...s, ep: 'e6' })).toBe('4k3/8/8/1pP5/8/8/8/4K3 w - - 0 1');
  });

  it('explains illegal setups', () => {
    const v = (fen: string) => {
      const r = validateEditor(editorStateFromFen(fen));
      return r.ok ? 'ok' : r.error;
    };
    expect(v('8/8/8/8/8/8/8/8 w - - 0 1')).toBe('The board is empty.');
    expect(v('8/8/8/8/8/8/8/4K3 w - - 0 1')).toBe('Each side needs exactly one king.');
    expect(v('4k3/8/8/8/8/8/8/P3K3 w - - 0 1')).toBe('Pawns can’t stand on the first or eighth rank.');
    expect(v('4k3/4R3/8/8/8/8/8/4K3 w - - 0 1')).toBe('The side not to move is in check.');
    expect(v('4k3/4R3/8/8/8/8/8/4K3 b - - 0 1')).toBe('ok');
  });
});
