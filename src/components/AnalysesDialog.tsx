import { useEffect, useState } from 'react';
import { deleteAnalysis, listAnalyses, moveCount, pgnFileName, treeToPgn, type Namer, type StoredAnalysis } from '../lib/analyses';

interface Props {
  /** The analysis in the tab in front. */
  analysis: StoredAnalysis;
  /** Analyses open in tabs, as they are now (storage can be a change behind). */
  open: Record<string, StoredAnalysis>;
  namer: Namer;
  onRename: (name: string) => void;
  onOpen: (a: StoredAnalysis) => void;
  onDeleted: (id: string) => void;
  onClose: () => void;
}

const formatDate = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function download(text: string, filename: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/x-chess-pgn' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function AnalysesDialog({ analysis, open, namer, onRename, onOpen, onDeleted, onClose }: Props) {
  const [list, setList] = useState<StoredAnalysis[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const refresh = () =>
    listAnalyses().then(setList, (e: Error) => {
      setList([]);
      setError(`Couldn’t read saved analyses: ${e.message}`);
    });
  useEffect(() => {
    refresh();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const name = namer(analysis).name;
  const displayName = (a: StoredAnalysis) => namer(a).name;
  const pgn = () => treeToPgn(analysis.tree, name);
  const empty = moveCount(analysis.tree) === 0;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal analyses" role="dialog" aria-label="Analyses" onClick={e => e.stopPropagation()}>
        <div className="popover-head">
          <h2>Analyses</h2>
          <button type="button" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <section>
          <h3>This tab</h3>
          <label className="field">
            <span className="sr-only">Name</span>
            <input value={analysis.name ?? ''} onChange={e => onRename(e.target.value)} placeholder={namer({ ...analysis, name: undefined }).name} aria-label="Name" />
          </label>
          <div className="row small">
            <button
              type="button"
              disabled={empty}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(pgn());
                  setCopied(true);
                } catch {
                  setError('Couldn’t copy to the clipboard. Use Download instead.');
                }
              }}
            >
              {copied ? 'Copied ✓' : 'Copy PGN'}
            </button>
            <button type="button" disabled={empty} onClick={() => download(pgn(), pgnFileName(name))}>
              Download PGN
            </button>
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </section>

        <section>
          <h3>On this device</h3>
          {list === null ? (
            <p className="muted">Loading…</p>
          ) : list.length === 0 ? (
            <p className="muted">Nothing here yet. Every analysis is kept as you go, with all its variations, and stays here when you close its tab.</p>
          ) : (
            <ul className="saved-list">
              {list.map(stored => ({ ...(open[stored.id] ?? stored), updatedAt: stored.updatedAt })).map(a => (
                <li key={a.id} className={open[a.id] ? 'current' : ''}>
                  <button type="button" className="saved-open" onClick={() => onOpen(a)}>
                    <span className="saved-name" title={namer(a).detail}>
                      {displayName(a)}
                    </span>
                    <span className="muted small">
                      {moveCount(a.tree)} move{moveCount(a.tree) === 1 ? '' : 's'} · {formatDate(a.updatedAt)}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="icon"
                    aria-label={`Delete ${displayName(a)}`}
                    onClick={async () => {
                      if (!confirm(`Delete “${displayName(a)}”?`)) return;
                      await deleteAnalysis(a.id);
                      onDeleted(a.id);
                      await refresh();
                    }}
                  >
                    🗑
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
