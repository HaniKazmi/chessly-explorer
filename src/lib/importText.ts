import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { parsePgn, startingPosition, type Node as PgnNode, type PgnNodeData } from 'chessops/pgn';
import { parseSan } from 'chessops/san';
import { isDrop } from 'chessops/types';
import { fenOf } from './chess';
import { addMove, newTree, type GameTree } from './tree';
import { setupError } from './editorSetup';

export type ImportResult = { ok: true; tree: GameTree; kind: 'fen' | 'pgn' } | { ok: false; error: string };

const looksLikeFen = (text: string) => /^[pnbrqkPNBRQK1-8]+(\/[pnbrqkPNBRQK1-8]+){7}(\s|$)/.test(text);

/** Accepts a FEN, a PGN (headers, comments and nested variations allowed) or a bare move list. */
export function importText(input: string): ImportResult {
  const text = input.trim();
  if (!text) return { ok: false, error: 'Nothing to import.' };

  if (looksLikeFen(text)) {
    const setup = parseFen(text);
    if (setup.isErr) return { ok: false, error: `Invalid FEN (${setup.error.message}).` };
    const pos = Chess.fromSetup(setup.value);
    if (pos.isErr) return { ok: false, error: setupError(pos.error) };
    return { ok: true, tree: newTree(fenOf(pos.value)), kind: 'fen' };
  }

  const games = parsePgn(text);
  const game = games[0];
  if (!game) return { ok: false, error: 'Could not read any moves.' };
  const start = startingPosition(game.headers);
  if (start.isErr) return { ok: false, error: `Invalid starting position in PGN: ${start.error.message}` };
  if (!(start.value instanceof Chess)) return { ok: false, error: 'Only standard chess is supported.' };
  if (!game.moves.children.length) return { ok: false, error: 'No moves found. Paste a FEN, a PGN or a move list like "1. e4 e5 2. Nf3".' };

  let tree = newTree(fenOf(start.value));
  const walk = (node: PgnNode<PgnNodeData>, pos: Chess, at: string, line: string[]): string | undefined => {
    for (const child of node.children) {
      const move = parseSan(pos, child.data.san);
      if (!move || isDrop(move)) return `Illegal move "${child.data.san}" after ${line.length ? line.join(' ') : 'the start'}.`;
      const res = addMove(tree, at, pos, move);
      tree = res.tree;
      const after = pos.clone();
      after.play(move);
      const err = walk(child, after, res.id, [...line, child.data.san]);
      if (err) return err;
    }
    return undefined;
  };
  const err = walk(game.moves, start.value, tree.root, []);
  return err ? { ok: false, error: err } : { ok: true, tree, kind: 'pgn' };
}
