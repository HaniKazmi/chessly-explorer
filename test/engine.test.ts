import { describe, expect, it } from 'vitest';
import { INITIAL_FEN } from 'chessops/fen';
import { Engine, formatScore, lineMoves, parseInfo, type EngineLine, type EngineWorker, type Search } from '../src/lib/engine';

describe('parseInfo', () => {
  const info = 'info depth 14 seldepth 20 multipv 2 score cp 34 nodes 123 nps 1000 hashfull 3 tbhits 0 time 120 pv e2e4 e7e5 g1f3';

  it('reads a line, scored from White’s side', () => {
    expect(parseInfo(info, 'white')).toEqual({ rank: 2, depth: 14, score: { cp: 34 }, pv: ['e2e4', 'e7e5', 'g1f3'] });
    // Stockfish scores for the side to move.
    expect(parseInfo(info, 'black')?.score).toEqual({ cp: -34 });
    expect(parseInfo('info depth 9 score mate -2 pv h7h8', 'black')).toEqual({ rank: 1, depth: 9, score: { mate: 2 }, pv: ['h7h8'] });
  });

  it('skips bounds, lines without moves, and everything else', () => {
    expect(parseInfo(info.replace('cp 34', 'cp 34 lowerbound'), 'white')).toBeUndefined();
    expect(parseInfo('info depth 0 score mate 0', 'white')).toBeUndefined();
    expect(parseInfo('info string NNUE evaluation enabled', 'white')).toBeUndefined();
    expect(parseInfo('bestmove e2e4 ponder e7e5', 'white')).toBeUndefined();
  });
});

describe('formatting', () => {
  it('formats scores', () => {
    expect(formatScore({ cp: 34 })).toBe('+0.3');
    expect(formatScore({ cp: -120 })).toBe('−1.2');
    expect(formatScore({ cp: 0 })).toBe('0.0');
    expect(formatScore({ mate: 3 })).toBe('#3');
    expect(formatScore({ mate: -2 })).toBe('#−2');
  });

  it('numbers a line in SAN, castling included, and stops at an illegal move', () => {
    const italian = 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
    expect(lineMoves(italian, ['e1g1', 'g8f6', 'd2d3', 'a1a5', 'h7h6'])).toEqual([
      { uci: 'e1g1', san: 'O-O', number: '4.' },
      { uci: 'g8f6', san: 'Nf6', number: undefined },
      { uci: 'd2d3', san: 'd3', number: '5.' },
    ]);
    const blackToMove = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    expect(lineMoves(blackToMove, ['c7c5', 'g1f3']).map(m => `${m.number ?? ''}${m.san}`)).toEqual(['1...c5', '2.Nf3']);
    expect(lineMoves(INITIAL_FEN, ['e7e5'])).toEqual([]);
  });
});

/** A stand-in engine that records commands and answers when told to. */
function fakeWorker() {
  const sent: string[] = [];
  const w: EngineWorker & { sent: string[]; say: (line: string) => void } = {
    sent,
    onmessage: null,
    onerror: null,
    postMessage: cmd => void sent.push(cmd),
    say: line => w.onmessage!({ data: line }),
  };
  return w;
}

function search(fen: string, log: string[]): Search {
  return {
    fen,
    turn: 'white',
    depth: 18,
    lines: 3,
    onUpdate: (lines: EngineLine[]) => log.push(`${fen}: ${lines.map(l => `${l.rank}:${l.pv[0]}`).join(' ')}`),
    onDone: () => log.push(`${fen}: done`),
  };
}

describe('Engine', () => {
  it('runs a search and reports its lines, best first', () => {
    const w = fakeWorker();
    const log: string[] = [];
    new Engine(w).search(search('A', log));
    expect(w.sent).toEqual(['uci', 'setoption name MultiPV value 3', 'position fen A', 'go depth 18']);
    w.say('info depth 1 multipv 2 score cp 10 pv d2d4');
    w.say('info depth 1 multipv 1 score cp 20 pv e2e4');
    w.say('bestmove e2e4');
    expect(log).toEqual(['A: 2:d2d4', 'A: 1:e2e4 2:d2d4', 'A: done']);
  });

  it('stops a running search before starting the next, ignoring what the stopped one still says', () => {
    const w = fakeWorker();
    const log: string[] = [];
    const engine = new Engine(w);
    engine.search(search('A', log));
    engine.search(search('B', log));
    // A third position before the engine has stopped: only the latest runs.
    engine.search(search('C', log));
    expect(w.sent.slice(4)).toEqual(['stop']);
    w.say('info depth 5 score cp 1 pv a2a3');
    w.say('bestmove a2a3');
    expect(w.sent.slice(5)).toEqual(['setoption name MultiPV value 3', 'position fen C', 'go depth 18']);
    w.say('info depth 1 score cp 2 pv c2c4');
    expect(log).toEqual(['C: 1:c2c4']);
  });

  it('cancels a search without starting another', () => {
    const w = fakeWorker();
    const log: string[] = [];
    const engine = new Engine(w);
    const a = search('A', log);
    engine.search(a);
    engine.cancel(a);
    w.say('info depth 3 score cp 1 pv e2e4');
    w.say('bestmove e2e4');
    expect(log).toEqual([]);
    expect(w.sent.at(-1)).toBe('stop');
    // Idle again: the next search starts at once.
    engine.search(search('B', log));
    expect(w.sent.at(-1)).toBe('go depth 18');
  });

  it('starts nothing for a cancelled search that was waiting', () => {
    const w = fakeWorker();
    const engine = new Engine(w);
    engine.search(search('A', []));
    const b = search('B', []);
    engine.search(b);
    engine.cancel(b);
    w.say('bestmove e2e4');
    expect(w.sent).not.toContain('position fen B');
  });
});
