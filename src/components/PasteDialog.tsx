import { useState } from 'react';
import { importText } from '../lib/importText';
import type { GameTree } from '../lib/tree';

export function PasteDialog({ onLoad, onClose }: { onLoad: (tree: GameTree) => void; onClose: () => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const r = importText(text);
    if (r.ok) onLoad(r.tree);
    else setError(r.error);
  };
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-label="Paste FEN or PGN" onClick={e => e.stopPropagation()}>
        <h2>Paste FEN, PGN or moves</h2>
        <textarea
          autoFocus
          rows={8}
          value={text}
          spellCheck={false}
          placeholder={'1. e4 e5 2. Nf3 Nc6 3. Bc4\n\nor a FEN, or a full game PGN (variations are kept)'}
          onChange={e => {
            setText(e.target.value);
            setError(null);
          }}
          onKeyDown={e => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit();
            if (e.key === 'Escape') onClose();
          }}
        />
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="row">
          <button type="button" className="primary" onClick={submit}>
            Load
          </button>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
