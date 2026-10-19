import { Chess, IllegalSetup } from 'chessops/chess';
import { makeFen, parseBoardFen, parseFen } from 'chessops/fen';
import { SquareSet } from 'chessops/squareSet';
import type { Board } from 'chessops/board';
import type { Color, SquareName } from 'chessops/types';
import { makeSquare, parseSquare } from 'chessops/util';

export type CastleFlag = 'K' | 'Q' | 'k' | 'q';
export const CASTLE_FLAGS: CastleFlag[] = ['K', 'Q', 'k', 'q'];

const CASTLE_SQUARES: Record<CastleFlag, { color: Color; king: SquareName; rook: SquareName }> = {
  K: { color: 'white', king: 'e1', rook: 'h1' },
  Q: { color: 'white', king: 'e1', rook: 'a1' },
  k: { color: 'black', king: 'e8', rook: 'h8' },
  q: { color: 'black', king: 'e8', rook: 'a8' },
};

export interface EditorState {
  /** Piece placement (first FEN field). */
  board: string;
  turn: Color;
  /**
   * Castling rights the user switched off. Rights are otherwise inferred from
   * king and rook standing on their home squares, so storing only the
   * exceptions makes moving pieces around update the rights naturally.
   */
  castlingOff: CastleFlag[];
  ep: SquareName | null;
}

export const boardOf = (state: EditorState): Board | undefined => {
  const b = parseBoardFen(state.board);
  return b.isOk ? b.value : undefined;
};

export function castlingAvailable(board: Board): Record<CastleFlag, boolean> {
  const has = (sq: SquareName, role: 'king' | 'rook', color: Color) => {
    const p = board.get(parseSquare(sq));
    return p?.role === role && p.color === color;
  };
  const out = {} as Record<CastleFlag, boolean>;
  for (const f of CASTLE_FLAGS) {
    const { color, king, rook } = CASTLE_SQUARES[f];
    out[f] = has(king, 'king', color) && has(rook, 'rook', color);
  }
  return out;
}

export function castlingRights(state: EditorState, board: Board): CastleFlag[] {
  const avail = castlingAvailable(board);
  return CASTLE_FLAGS.filter(f => avail[f] && !state.castlingOff.includes(f));
}

/** Squares that could carry an en-passant target: behind a pawn that could just have double-pushed. */
export function epCandidates(board: Board, turn: Color): SquareName[] {
  const out: SquareName[] = [];
  const them = turn === 'white' ? 'black' : 'white';
  // White to move: a black pawn on rank 5 that came from rank 7 via rank 6.
  const [pawnRank, epRank, fromRank] = turn === 'white' ? [4, 5, 6] : [3, 2, 1];
  for (let file = 0; file < 8; file++) {
    const pawn = board.get(pawnRank * 8 + file);
    if (pawn?.role !== 'pawn' || pawn.color !== them) continue;
    if (board.occupied.has(epRank * 8 + file) || board.occupied.has(fromRank * 8 + file)) continue;
    out.push(makeSquare(epRank * 8 + file));
  }
  return out;
}

export function editorFen(state: EditorState): string | undefined {
  const board = boardOf(state);
  if (!board) return undefined;
  const ep = state.ep && epCandidates(board, state.turn).includes(state.ep) ? parseSquare(state.ep) : undefined;
  const rights = castlingRights(state, board).reduce((s, f) => s.with(parseSquare(CASTLE_SQUARES[f].rook)), SquareSet.empty());
  return makeFen({ board, turn: state.turn, castlingRights: rights, epSquare: ep, pockets: undefined, remainingChecks: undefined, halfmoves: 0, fullmoves: 1 });
}

export function setupError(err: Error): string {
  switch (err.message) {
    case IllegalSetup.Empty:
      return 'The board is empty.';
    case IllegalSetup.Kings:
      return 'Each side needs exactly one king.';
    case IllegalSetup.PawnsOnBackrank:
      return 'Pawns can’t stand on the first or eighth rank.';
    case IllegalSetup.OppositeCheck:
      return 'The side not to move is in check.';
    default:
      return `Illegal position (${err.message}).`;
  }
}

export type Validation = { ok: true; fen: string; pos: Chess } | { ok: false; error: string };

export function validateEditor(state: EditorState): Validation {
  const fen = editorFen(state);
  const setup = fen ? parseFen(fen) : undefined;
  if (!fen || !setup || setup.isErr) return { ok: false, error: 'Invalid board.' };
  const pos = Chess.fromSetup(setup.value);
  return pos.isOk ? { ok: true, fen, pos: pos.value } : { ok: false, error: setupError(pos.error) };
}

export const editorStateFromFen = (fen: string): EditorState => {
  const [board, turn, castling = '-', ep = '-'] = fen.trim().split(/\s+/);
  const avail = CASTLE_FLAGS.filter(f => castling.includes(f));
  return {
    board,
    turn: turn === 'b' ? 'black' : 'white',
    castlingOff: CASTLE_FLAGS.filter(f => !avail.includes(f)),
    ep: ep !== '-' ? (ep as SquareName) : null,
  };
};
