import { useEffect, useState } from 'react';
import { deleteAnalysis, listAnalyses, moveCount, pgnFileName, treeToPgn, type SavedAnalysis } from '../lib/analyses';
import type { GameTree } from '../lib/tree';

interface Props {
  tree: GameTree;
  /** The saved analysis the board came from, if any. */
  saved: SavedAnalysis | undefined;
  dirty: boolean;
  suggestedName: string;
  onSave: (name: string, asNew: boolean) => Promise<void>;
  onLoad: (a: SavedAnalysis) => void;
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

export function AnalysesDialog({ tree, saved, dirty, suggestedName, onSave, onLoad, onDeleted, onClose }: Props) {
  const [name, setName] = useState(saved?.name ?? suggestedName);
  const [list, setList] = useState<SavedAnalysis[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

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

  const save = async (asNew: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await onSave(name.trim() || suggestedName, asNew);
      await refresh();
    } catch (e) {
      setError(`Couldn’t save: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const pgn = () => treeToPgn(tree, name.trim() || suggestedName);
  const empty = moveCount(tree) === 0;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal analyses" role="dialog" aria-label="Saved analyses" onClick={e => e.stopPropagation()}>
        <div className="popover-head">
          <h2>Analyses</h2>
          <button type="button" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <section>
          <h3>{saved ? (dirty ? 'Unsaved changes' : 'Saved') : 'This analysis'}</h3>
          <label className="field">
            <span className="sr-only">Name</span>
            <input value={name} onChange={e => setName(e.target.value)} placeholder={suggestedName} aria-label="Name" />
          </label>
          <div className="row">
            {saved ? (
              <>
                <button type="button" className="primary" disabled={busy || (!dirty && name.trim() === saved.name)} onClick={() => save(false)}>
                  Save changes
                </button>
                <button type="button" disabled={busy} onClick={() => save(true)}>
                  Save as new
                </button>
              </>
            ) : (
              <button type="button" className="primary" disabled={busy} onClick={() => save(false)}>
                Save
              </button>
            )}
          </div>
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
            <button type="button" disabled={empty} onClick={() => download(pgn(), pgnFileName(name.trim() || suggestedName))}>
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
          <h3>Saved on this device</h3>
          {list === null ? (
            <p className="muted">Loading…</p>
          ) : list.length === 0 ? (
            <p className="muted">Nothing saved yet. Saved analyses keep every variation and open where you left off.</p>
          ) : (
            <ul className="saved-list">
              {list.map(a => (
                <li key={a.id} className={a.id === saved?.id ? 'current' : ''}>
                  <button type="button" className="saved-open" onClick={() => onLoad(a)}>
                    <span className="saved-name">{a.name}</span>
                    <span className="muted small">
                      {moveCount(a.tree)} move{moveCount(a.tree) === 1 ? '' : 's'} · {formatDate(a.savedAt)}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="icon"
                    aria-label={`Delete ${a.name}`}
                    onClick={async () => {
                      if (!confirm(`Delete “${a.name}”?`)) return;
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
