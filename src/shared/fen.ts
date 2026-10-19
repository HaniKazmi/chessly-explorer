import { Chess, type Position } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';

/**
 * Lookup key for a position from an already-validated chessops position:
 * the first four FEN fields, without move counters.
 *
 * `toSetup()` reports the en-passant square only when an en-passant capture is
 * actually legal, and castling rights only where king and rook still stand on
 * their squares, which is what makes keys from different sources comparable.
 */
export const positionKey = (pos: Position): string => makeFen(pos.toSetup(), { epd: true });

/**
 * Normalizes any FEN into a {@link positionKey}.
 *
 * Chessly writes an en-passant square after every double pawn push (e.g.
 * `... b - d3 0 8`) whereas chessops, Lichess and chess.com only write it when
 * the capture is legal; without this, every position directly after a double
 * push would fail to match. Counters are dropped because the same position is
 * reached at different move numbers through transpositions.
 *
 * Throws on an unparseable FEN. A parseable but illegal setup (which Chessly
 * data shouldn't contain) still gets a deterministic key, minus counters.
 */
export function normalizeFen(fen: string): string {
  const setup = parseFen(fen.trim()).unwrap();
  const pos = Chess.fromSetup(setup);
  return pos.isOk ? positionKey(pos.value) : makeFen(setup, { epd: true });
}

export function tryNormalizeFen(fen: string): string | undefined {
  try {
    return normalizeFen(fen);
  } catch {
    return undefined;
  }
}
