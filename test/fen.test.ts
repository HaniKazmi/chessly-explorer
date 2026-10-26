import { describe, expect, it } from 'vitest';
import { normalizeFen, tryNormalizeFen } from '../src/shared/fen';

describe('normalizeFen', () => {
  it('drops move counters', () => {
    expect(normalizeFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBe(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -',
    );
  });

  it('drops an en-passant square when no capture is legal (Chessly style after a double push)', () => {
    // 1.e4: Chessly writes e3, but no black pawn can capture.
    expect(normalizeFen('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1')).toBe(
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -',
    );
  });

  it('keeps the en-passant square when the capture is legal', () => {
    // 1.e4 Nf6 2.e5 d5: exd6 e.p. is legal.
    const fen = 'rnbqkb1r/ppp1pppp/5n2/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3';
    expect(normalizeFen(fen)).toBe('rnbqkb1r/ppp1pppp/5n2/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6');
  });

  it('drops an en-passant square when the capturing pawn is pinned', () => {
    // White king a5, white pawn b5, black pawn c5 just pushed, black rook h5:
    // bxc6 would expose the king along the fifth rank.
    expect(normalizeFen('4k3/8/8/KPp4r/8/8/8/8 w - c6 0 2')).toBe('4k3/8/8/KPp4r/8/8/8/8 w - -');
  });

  it('drops castling rights that the piece placement contradicts', () => {
    expect(normalizeFen('4k3/8/8/8/8/8/8/4K3 w KQkq - 0 1')).toBe('4k3/8/8/8/8/8/8/4K3 w - -');
  });

  it('accepts EPD-style input without counters', () => {
    expect(normalizeFen('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3')).toBe(
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -',
    );
  });

  it('rejects garbage', () => {
    expect(() => normalizeFen('not a fen')).toThrow();
    expect(tryNormalizeFen('not a fen')).toBeUndefined();
  });
});
