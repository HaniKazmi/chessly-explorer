import { Chess, normalizeMove } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import { isDrop, type NormalMove, type Role, type SquareName } from 'chessops/types';
import { kingCastlesTo, makeSquare, parseSquare, squareFile } from 'chessops/util';
import { positionKey } from '../shared/fen';

export { positionKey };

/** Parses a full FEN into a legal position, or undefined. */
export function positionFromFen(fen: string): Chess | undefined {
  const setup = parseFen(fen);
  if (setup.isErr) return undefined;
  const pos = Chess.fromSetup(setup.value);
  return pos.isOk ? pos.value : undefined;
}

export const fenOf = (pos: Chess): string => makeFen(pos.toSetup());

export interface Played {
  move: NormalMove;
  san: string;
  after: Chess;
}

export function play(pos: Chess, move: NormalMove): Played {
  const san = makeSan(pos, move);
  const after = pos.clone();
  after.play(move);
  return { move, san, after };
}

/**
 * Resolves a book move to a legal move here. SAN is tried first; if Chessly's
 * SAN doesn't parse (unusual disambiguation, odd notation) the legal move
 * leading to the book's `next` position is used instead.
 */
export function resolveBookMove(pos: Chess, san: string, next?: string): NormalMove | undefined {
  const m = parseSan(pos, san);
  if (m && !isDrop(m)) {
    if (!next) return m;
    const after = pos.clone();
    after.play(m);
    if (positionKey(after) === next) return m;
  }
  if (!next) return undefined;
  for (const [from, dests] of pos.allDests()) {
    for (const to of dests) {
      const promos = pos.board.pawn.has(from) && (to >> 3 === 0 || to >> 3 === 7) ? (['queen', 'rook', 'bishop', 'knight'] as const) : [undefined];
      for (const promotion of promos) {
        const cand: NormalMove = { from, to, promotion };
        const after = pos.clone();
        after.play(cand);
        if (positionKey(after) === next) return cand;
      }
    }
  }
  return undefined;
}

/**
 * Converts a chessground drag (orig/dest squares) into a chessops move.
 * Chessground drags the king two squares to castle; chessops encodes
 * castling as king-takes-own-rook, which normalizeMove handles.
 */
export function moveFromSquares(pos: Chess, orig: SquareName, dest: SquareName, promotion?: Role): NormalMove {
  return normalizeMove(pos, { from: parseSquare(orig), to: parseSquare(dest), promotion }) as NormalMove;
}

export function needsPromotion(pos: Chess, orig: SquareName, dest: SquareName): boolean {
  const from = parseSquare(orig);
  const rank = parseSquare(dest) >> 3;
  return pos.board.pawn.has(from) && (rank === 0 || rank === 7);
}

/** Arrow endpoints for drawing a move; castling points at the king's destination, not the rook. */
export function arrowSquares(pos: Chess, move: NormalMove): [SquareName, SquareName] {
  const king = pos.board.kingOf(pos.turn);
  if (move.from === king && pos.board.rook.intersect(pos.board[pos.turn]).has(move.to)) {
    const side = squareFile(move.to) < squareFile(move.from) ? 'a' : 'h';
    return [makeSquare(move.from), makeSquare(kingCastlesTo(pos.turn, side))];
  }
  return [makeSquare(move.from), makeSquare(move.to)];
}
