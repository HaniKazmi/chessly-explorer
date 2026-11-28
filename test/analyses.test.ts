import { describe, expect, it } from 'vitest';
import { parseSan } from 'chessops/san';
import type { NormalMove } from 'chessops/types';
import { INITIAL_FEN } from 'chessops/fen';
import { defaultName, isAnalysis, pgnFileName, sameTree, treeToPgn } from '../src/lib/analyses';
import { positionFromFen } from '../src/lib/chess';
import { importText } from '../src/lib/importText';
import { addMove, mainlineFrom, newTree, type GameTree } from '../src/lib/tree';

function line(tree: GameTree, at: string, sans: string[]) {
  for (const san of sans) {
    const pos = positionFromFen(tree.nodes[at].fen)!;
    const r = addMove(tree, at, pos, parseSan(pos, san) as NormalMove);
    tree = r.tree;
    at = r.id;
  }
  return { tree, at };
}

describe('treeToPgn', () => {
  it('writes every variation and reads back into the same tree', () => {
    let { tree } = line(newTree(INITIAL_FEN), 'n0', ['e4', 'e5', 'Nf3', 'Nc6']);
    const e4 = tree.nodes[tree.root].children[0];
    tree = line(tree, e4, ['c5', 'Nf3', 'd6']).tree;
    const nf3 = mainlineFrom(tree, tree.root)[3].id;
    tree = line(tree, tree.nodes[nf3].parent!, ['Bc4']).tree;

    const pgn = treeToPgn(tree, 'My line');
    expect(pgn).toContain('[Event "My line"]');
    expect(pgn).toContain('1. e4 e5 ( 1... c5 2. Nf3 d6 ) 2. Nf3 ( 2. Bc4 ) 2... Nc6');

    const back = importText(pgn);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    const sans = (t: GameTree) => Object.values(t.nodes).map(n => n.san).sort();
    expect(sans(back.tree)).toEqual(sans(tree));
    expect(mainlineFrom(back.tree, back.tree.root).map(n => n.san)).toEqual([null, 'e4', 'e5', 'Nf3', 'Nc6']);
  });

  it('records a set-up start position so move numbers and legality survive', () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
    const { tree } = line(newTree(fen), 'n0', ['Bc4']);
    const pgn = treeToPgn(tree);
    expect(pgn).toContain(`[FEN "${fen}"]`);
    expect(pgn).toContain('3. Bc4');
    const back = importText(pgn);
    expect(back.ok && back.tree.nodes[back.tree.root].fen).toBe(fen);
  });
});

describe('analysis helpers', () => {
  it('names an analysis after its opening moves, or its position', () => {
    expect(defaultName(line(newTree(INITIAL_FEN), 'n0', ['e4', 'e5', 'Nf3']).tree)).toBe('1. e4 e5 2. Nf3');
    const long = line(newTree(INITIAL_FEN), 'n0', ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd4']).tree;
    expect(defaultName(long)).toBe('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 …');
    // A variation alone doesn't make the main line look cut short.
    const withVariation = line(line(newTree(INITIAL_FEN), 'n0', ['e4', 'e5']).tree, 'n0', ['d4']).tree;
    expect(defaultName(withVariation)).toBe('1. e4 e5');
    expect(defaultName(newTree(INITIAL_FEN))).toBe('Starting position');
    expect(defaultName(newTree('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'))).toBe('Position 4k3/8/8/8/8/8/4P3/4K3');
    const black = newTree('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
    expect(defaultName(line(black, 'n0', ['c5']).tree)).toBe('1... c5');
  });

  it('rejects stored data that no longer holds together', () => {
    const { tree, at } = line(newTree(INITIAL_FEN), 'n0', ['e4']);
    expect(isAnalysis({ tree, current: at, orientation: 'white' })).toBe(true);
    expect(isAnalysis({ tree, current: 'n99', orientation: 'white' })).toBe(false);
    expect(isAnalysis({ tree: { ...tree, root: 'nope' }, current: at })).toBe(false);
    expect(isAnalysis({ tree: { ...tree, nodes: { ...tree.nodes, n0: { ...tree.nodes.n0, children: ['gone'] } } }, current: at })).toBe(false);
    expect(isAnalysis({ tree: { ...tree, nodes: { ...tree.nodes, n1: { ...tree.nodes.n1, fen: 'garbage' } } }, current: at })).toBe(false);
    expect(isAnalysis(null)).toBe(false);
  });

  it('compares trees by their moves', () => {
    const a = line(newTree(INITIAL_FEN), 'n0', ['e4']).tree;
    expect(sameTree(a, structuredClone(a))).toBe(true);
    expect(sameTree(a, line(a, 'n1', ['e5']).tree)).toBe(false);
  });

  it('makes safe file names', () => {
    expect(pgnFileName('1. e4 e5 2. Nf3 …')).toBe('1._e4_e5_2._Nf3.pgn');
    expect(pgnFileName('///')).toBe('analysis.pgn');
  });
});
