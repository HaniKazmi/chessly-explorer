import { useEffect, useMemo, useState } from 'react';
import { formatScore, getEngine, lineMoves, type EngineLine, type Search } from '../lib/engine';
import type { Color } from '../shared/book';

/** Deep enough to trust for opening choices, and quick on a phone. */
export const ENGINE_DEPTH = 18;
const ENGINE_LINES = 3;
/** Moves of each line shown. */
const SHOWN_MOVES = 10;

export interface EngineState {
  fen: string | null;
  lines: EngineLine[];
  done: boolean;
  error: boolean;
}

// One empty list, so a position with no lines yet doesn't redraw the board each render.
const NO_LINES: EngineLine[] = [];

function usePageVisible(): boolean {
  const [visible, setVisible] = useState(() => !document.hidden);
  useEffect(() => {
    const onChange = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);
  return visible;
}

/**
 * Analyses `fen` (null for nothing). The search stops while the app is in the
 * background, so it doesn't run down a phone's battery, and starts over when
 * it comes back.
 */
export function useEngine(fen: string | null, turn: Color): EngineState {
  const visible = usePageVisible();
  const [state, setState] = useState<EngineState>({ fen: null, lines: NO_LINES, done: false, error: false });

  useEffect(() => {
    if (!fen || !visible) return;
    let engine;
    try {
      engine = getEngine();
    } catch {
      setState({ fen, lines: NO_LINES, done: true, error: true });
      return;
    }
    setState({ fen, lines: NO_LINES, done: false, error: false });
    engine.onError = () => setState({ fen, lines: NO_LINES, done: true, error: true });
    const s: Search = {
      fen,
      turn,
      depth: ENGINE_DEPTH,
      lines: ENGINE_LINES,
      onUpdate: lines => setState({ fen, lines, done: false, error: false }),
      onDone: () => setState(st => (st.fen === fen ? { ...st, done: true } : st)),
    };
    engine.search(s);
    return () => engine.cancel(s);
  }, [fen, turn, visible]);

  return state.fen === fen ? state : { fen, lines: NO_LINES, done: false, error: false };
}

interface Props {
  on: boolean;
  onToggle: (on: boolean) => void;
  /** Why there's nothing to analyse here (checkmate, stalemate), if so. */
  over?: string;
  /** The active courses have moves here, and the user hasn't asked for the engine anyway. */
  covered: boolean;
  onAnalyseAnyway: () => void;
  state: EngineState;
  /** Plays a line's moves, up to the one clicked. */
  onPlay: (uci: string[]) => void;
}

export function EnginePanel({ on, onToggle, over, covered, onAnalyseAnyway, state, onPlay }: Props) {
  const { fen, lines, done, error } = state;
  const shown = useMemo(() => (fen ? lines.map(l => ({ line: l, moves: lineMoves(fen, l.pv).slice(0, SHOWN_MOVES) })) : []), [fen, lines]);

  return (
    <div className="card engine">
      <h2 className="engine-head">
        Engine
        <label className="toggle-inline">
          <input type="checkbox" checked={on} onChange={e => onToggle(e.target.checked)} /> Stockfish
        </label>
      </h2>
      {!on ? (
        <p className="muted small">Turn on to see Stockfish’s best moves where your courses have none. It runs on this device.</p>
      ) : over ? (
        <p className="muted small">{over}</p>
      ) : covered ? (
        <p className="muted small">
          Your courses cover this position.{' '}
          <button type="button" className="link" onClick={onAnalyseAnyway}>
            Analyse anyway
          </button>
        </p>
      ) : error ? (
        <p className="error">Couldn’t start the engine.</p>
      ) : !shown.length ? (
        <p className="muted small">Thinking…</p>
      ) : (
        <>
          <ol className="engine-lines">
            {shown.map(({ line, moves }) => (
              <li key={line.rank}>
                <span className={`eval ${'mate' in line.score ? (line.score.mate > 0 ? 'white' : 'black') : line.score.cp >= 0 ? 'white' : 'black'}`}>
                  {formatScore(line.score)}
                </span>
                <span className="engine-pv">
                  {moves.map((m, i) => (
                    <button
                      key={i}
                      type="button"
                      className="move"
                      title={i === 0 ? 'Play this move' : 'Play the line to here'}
                      onClick={() => onPlay(moves.slice(0, i + 1).map(x => x.uci))}
                    >
                      {m.number && <span className="num">{m.number}</span>}
                      {m.san}
                    </button>
                  ))}
                </span>
              </li>
            ))}
          </ol>
          <p className="muted small engine-depth" aria-live="polite">
            Depth {shown[0].line.depth}
            {done ? '' : `/${ENGINE_DEPTH} …`} · Stockfish 19 lite · scores from White’s side
          </p>
        </>
      )}
    </div>
  );
}
