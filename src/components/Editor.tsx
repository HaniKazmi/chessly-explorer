import { createElement, useEffect, useMemo, useRef, useState } from 'react';
import type { Api } from 'chessground/api';
import type { Config } from 'chessground/config';
import type { Key, Piece, Role } from 'chessground/types';
import type { Color } from '../shared/book';
import { Chessboard } from './Chessboard';
import {
  boardOf,
  CASTLE_FLAGS,
  castlingAvailable,
  editorFen,
  editorStateFromFen,
  epCandidates,
  validateEditor,
  type CastleFlag,
  type EditorState,
} from '../lib/editorSetup';

const START_BOARD = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
const ROLES: Role[] = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'];
const CASTLE_LABELS: Record<CastleFlag, string> = { K: 'White O-O', Q: 'White O-O-O', k: 'Black O-O', q: 'Black O-O-O' };

type Tool = 'pointer' | 'trash' | Piece;
const sameTool = (a: Tool, b: Tool) => (typeof a === 'string' || typeof b === 'string' ? a === b : a.role === b.role && a.color === b.color);

// chessground's piece CSS targets <piece> elements inside .cg-wrap.
const PieceIcon = ({ piece }: { piece: Piece }) => createElement('piece', { className: `${piece.color} ${piece.role}` });

interface Props {
  state: EditorState;
  onChange: (s: EditorState) => void;
  orientation: Color;
  onFlip: () => void;
  onPlay: (fen: string) => void;
  onCancel: () => void;
}

export function Editor({ state, onChange, orientation, onFlip, onPlay, onCancel }: Props) {
  const api = useRef<Api>(undefined);
  const wrap = useRef<HTMLDivElement>(null);
  const [tool, setTool] = useState<Tool>('pointer');
  const stateRef = useRef(state);
  stateRef.current = state;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const toolRef = useRef(tool);
  toolRef.current = tool;

  const config = useMemo<Config>(
    () => ({
      fen: state.board,
      orientation,
      movable: { free: true, color: 'both', showDests: false },
      draggable: { deleteOnDropOff: true },
      premovable: { enabled: false },
      highlight: { lastMove: false },
      animation: { enabled: false },
      drawable: { enabled: false },
      events: {
        // Chessground owns drag edits (moving, dropping new pieces, dragging off
        // to delete); its placement is read back as the source of truth.
        change: () => {
          const board = api.current?.getFen();
          if (board && board !== stateRef.current.board) onChangeRef.current({ ...stateRef.current, board });
        },
      },
    }),
    [state.board, orientation],
  );

  // Tap-to-place: with a piece or the trash selected, clicks on the board edit
  // squares directly. The listener runs in the capture phase so chessground
  // never sees the event and doesn't start a selection or drag.
  useEffect(() => {
    const el = wrap.current!;
    const handler = (e: MouseEvent | TouchEvent) => {
      const t = toolRef.current;
      if (t === 'pointer' || !api.current) return;
      const pt = 'touches' in e ? e.touches[0] : e;
      if (!pt) return;
      const key = api.current.getKeyAtDomPos([pt.clientX, pt.clientY]);
      if (!key) return;
      e.preventDefault();
      e.stopPropagation();
      const current = api.current.state.pieces.get(key);
      const next: Piece | undefined = t === 'trash' || (current && current.role === t.role && current.color === t.color) ? undefined : t;
      api.current.setPieces(new Map([[key as Key, next]]));
      onChangeRef.current({ ...stateRef.current, board: api.current.getFen() });
    };
    el.addEventListener('mousedown', handler, true);
    el.addEventListener('touchstart', handler, { capture: true, passive: false });
    return () => {
      el.removeEventListener('mousedown', handler, true);
      el.removeEventListener('touchstart', handler, true);
    };
  }, []);

  const board = boardOf(state);
  const avail = board ? castlingAvailable(board) : undefined;
  const eps = board ? epCandidates(board, state.turn) : [];
  const validation = validateEditor(state);
  const fen = editorFen(state) ?? '';
  const [fenInput, setFenInput] = useState<string | null>(null);

  const palette = (color: Color) => (
    <div className="cg-wrap palette" aria-label={`${color} pieces`}>
      {ROLES.map(role => {
        const piece: Piece = { role, color };
        return (
          <button
            key={role}
            type="button"
            className={`palette-piece ${sameTool(tool, piece) ? 'active' : ''}`}
            title={`${color} ${role}: drag onto the board, or select and tap squares`}
            data-piece={`${color}-${role}`}
            // Pressing starts a drag onto the board; a plain click (press and
            // release on the button) selects the piece for tap-to-place instead.
            onMouseDown={e => api.current?.dragNewPiece(piece, e.nativeEvent, true)}
            onTouchStart={e => api.current?.dragNewPiece(piece, e.nativeEvent, true)}
            onClick={() => setTool(sameTool(tool, piece) ? 'pointer' : piece)}
          >
            <PieceIcon piece={piece} />
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="layout editor-layout">
      <section className="board-col">
        {palette(orientation === 'white' ? 'black' : 'white')}
        <div ref={wrap} className="board-wrap">
          <Chessboard config={config} onApi={a => (api.current = a)} />
        </div>
        {palette(orientation)}
        <div className="toolbar">
          <button type="button" className={tool === 'pointer' ? 'active' : ''} onClick={() => setTool('pointer')} title="Move pieces">
            ✋ Move
          </button>
          <button type="button" className={tool === 'trash' ? 'active' : ''} onClick={() => setTool('trash')} title="Tap squares to remove pieces">
            🗑 Erase
          </button>
          <button type="button" onClick={onFlip}>⇅ Flip</button>
        </div>
      </section>
      <section className="panel-col">
        <div className="card">
          <h2>Set up a position</h2>
          <div className="row">
            <button type="button" onClick={() => onChange({ board: START_BOARD, turn: 'white', castlingOff: [], ep: null })}>Start position</button>
            <button type="button" onClick={() => onChange({ ...state, board: '8/8/8/8/8/8/8/8', ep: null })}>Clear board</button>
          </div>
          <fieldset>
            <legend>Side to move</legend>
            {(['white', 'black'] as const).map(c => (
              <label key={c}>
                <input type="radio" name="turn" checked={state.turn === c} onChange={() => onChange({ ...state, turn: c, ep: null })} /> {c === 'white' ? 'White' : 'Black'}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>Castling</legend>
            {CASTLE_FLAGS.map(f => (
              <label key={f} className={avail?.[f] ? '' : 'disabled'} title={avail?.[f] ? '' : 'King or rook is not on its starting square'}>
                <input
                  type="checkbox"
                  disabled={!avail?.[f]}
                  checked={!!avail?.[f] && !state.castlingOff.includes(f)}
                  onChange={e =>
                    onChange({ ...state, castlingOff: e.target.checked ? state.castlingOff.filter(x => x !== f) : [...state.castlingOff, f] })
                  }
                />{' '}
                {CASTLE_LABELS[f]}
              </label>
            ))}
          </fieldset>
          <label className="field">
            En passant{' '}
            <select value={state.ep && eps.includes(state.ep) ? state.ep : ''} onChange={e => onChange({ ...state, ep: (e.target.value || null) as EditorState['ep'] })} disabled={!eps.length}>
              <option value="">none</option>
              {eps.map(sq => (
                <option key={sq} value={sq}>
                  {sq}
                </option>
              ))}
            </select>
          </label>
          <label className="field fen-field">
            FEN
            <input
              value={fenInput ?? fen}
              spellCheck={false}
              onChange={e => setFenInput(e.target.value)}
              onBlur={() => {
                if (fenInput !== null && fenInput.trim().split(/\s+/)[0]?.split('/').length === 8) onChange(editorStateFromFen(fenInput));
                setFenInput(null);
              }}
            />
          </label>
          {!validation.ok && (
            <p className="error" role="alert">
              {validation.error}
            </p>
          )}
          <div className="row editor-actions">
            <button type="button" className="primary" disabled={!validation.ok} onClick={() => validation.ok && onPlay(validation.fen)}>
              Done — explore from here
            </button>
            <button type="button" onClick={onCancel}>
              Cancel
            </button>
          </div>
        </div>
        <p className="hint">Drag pieces from the palettes onto the board, or select a piece and tap squares. Drag a piece off the board to remove it.</p>
      </section>
    </div>
  );
}
