import { normalizeMove, type Chess } from 'chessops/chess';
import { makeSanAndPlay } from 'chessops/san';
import { isNormal, type NormalMove } from 'chessops/types';
import { parseUci } from 'chessops/util';
import type { Color } from '../shared/book';
import { positionFromFen } from './chess';

/** A score from White's point of view: centipawns, or moves to mate (negative when Black mates). */
export type Score = { cp: number } | { mate: number };

export interface EngineLine {
  /** 1 for the best line, 2 for the next, … */
  rank: number;
  depth: number;
  score: Score;
  /** The line's moves, in UCI notation. */
  pv: string[];
}

/**
 * Reads a UCI `info` line into an engine line, or undefined if it carries no
 * line or only a bound from an unfinished search. Stockfish scores from the
 * side to move; `turn` turns that into White's point of view.
 */
export function parseInfo(text: string, turn: Color): EngineLine | undefined {
  const t = text.trim().split(/\s+/);
  if (t[0] !== 'info' || t.includes('lowerbound') || t.includes('upperbound')) return undefined;
  const at = (key: string) => {
    const i = t.indexOf(key);
    return i < 0 ? undefined : t[i + 1];
  };
  const pvAt = t.indexOf('pv');
  const depth = Number(at('depth'));
  const kind = at('score');
  const value = Number(t[t.indexOf('score') + 2]);
  if (pvAt < 0 || !Number.isFinite(depth) || (kind !== 'cp' && kind !== 'mate') || !Number.isFinite(value)) return undefined;
  const sign = turn === 'white' ? 1 : -1;
  return {
    rank: Number(at('multipv') ?? 1),
    depth,
    score: kind === 'cp' ? { cp: sign * value } : { mate: sign * value },
    pv: t.slice(pvAt + 1),
  };
}

/** "+0.3", "−1.2", "#4", "#−2". */
export function formatScore(s: Score): string {
  const minus = '−';
  if ('mate' in s) return `#${s.mate < 0 ? minus : ''}${Math.abs(s.mate)}`;
  const pawns = (s.cp / 100).toFixed(1);
  return s.cp > 0 ? `+${pawns}` : s.cp < 0 ? minus + pawns.slice(1) : '0.0';
}

export interface LineMove {
  uci: string;
  san: string;
  /** "12." before White's moves, and before the first move if Black's ("12..."). */
  number?: string;
}

/**
 * An engine move as a legal chessops move here, or undefined. Engines castle
 * king-two-squares (e1g1); chessops castles king-takes-rook.
 */
export function engineMove(pos: Chess, uci: string): NormalMove | undefined {
  const m = parseUci(uci);
  if (!m || !isNormal(m)) return undefined;
  const move = normalizeMove(pos, m) as NormalMove;
  return pos.isLegal(move) ? move : undefined;
}

/** A line's moves in SAN, numbered, stopping at anything illegal. */
export function lineMoves(fen: string, pv: string[]): LineMove[] {
  const pos = positionFromFen(fen);
  if (!pos) return [];
  const out: LineMove[] = [];
  for (const uci of pv) {
    const move = engineMove(pos, uci);
    if (!move) break;
    const number = pos.turn === 'white' ? `${pos.fullmoves}.` : out.length === 0 ? `${pos.fullmoves}...` : undefined;
    out.push({ uci, san: makeSanAndPlay(pos, move), number });
  }
  return out;
}

export interface Search {
  fen: string;
  turn: Color;
  depth: number;
  lines: number;
  /** The lines so far, best first, each time one deepens. */
  onUpdate: (lines: EngineLine[]) => void;
  onDone: () => void;
}

/** What the engine runs in: a Web Worker, or a stand-in for one in tests. */
export interface EngineWorker {
  postMessage(cmd: string): void;
  onmessage: ((e: { data: unknown }) => void) | null;
  onerror: ((e: unknown) => void) | null;
}

/**
 * Talks UCI to one engine and keeps one search running at a time. A new
 * search stops the running one; the engine still answers the stopped search
 * with a final `bestmove`, so its output is ignored until then, and the new
 * search starts after it.
 */
export class Engine {
  private running?: Search;
  private lines = new Map<number, EngineLine>();
  private stopping = false;
  private next?: Search;
  failed = false;
  onError?: () => void;

  constructor(private worker: EngineWorker) {
    worker.onmessage = e => this.receive(String(e.data));
    worker.onerror = () => {
      this.failed = true;
      this.onError?.();
    };
    worker.postMessage('uci');
  }

  /** Starts `s`, stopping whatever was running. */
  search(s: Search) {
    if (this.running) {
      this.next = s;
      this.stop();
    } else this.start(s);
  }

  /** Stops `s` if it is running or waiting to; its callbacks are not called again. */
  cancel(s: Search) {
    if (this.next === s) this.next = undefined;
    if (this.running === s) this.stop();
  }

  private stop() {
    if (this.stopping) return;
    this.stopping = true;
    this.worker.postMessage('stop');
  }

  private start(s: Search) {
    this.running = s;
    this.lines = new Map();
    this.worker.postMessage(`setoption name MultiPV value ${s.lines}`);
    this.worker.postMessage(`position fen ${s.fen}`);
    this.worker.postMessage(`go depth ${s.depth}`);
  }

  private receive(text: string) {
    if (text.startsWith('bestmove')) {
      const done = this.stopping ? undefined : this.running;
      this.running = undefined;
      this.stopping = false;
      done?.onDone();
      const next = this.next;
      this.next = undefined;
      if (next) this.start(next);
      return;
    }
    const s = this.running;
    if (!s || this.stopping) return;
    const line = parseInfo(text, s.turn);
    if (!line) return;
    this.lines.set(line.rank, line);
    s.onUpdate([...this.lines.values()].sort((a, b) => a.rank - b.rank));
  }
}

// The lite, single-threaded Stockfish build (public/engine): small enough to
// load on a phone, and it needs no cross-origin isolation, so any static host
// serves it. Loaded the first time it is used.
let shared: Engine | undefined;

export function getEngine(): Engine {
  if (!shared || shared.failed) {
    const url = new URL('engine/stockfish-19-lite-single.js', document.baseURI);
    shared = new Engine(new Worker(url) as unknown as EngineWorker);
  }
  return shared;
}
