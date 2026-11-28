import { useEffect, useRef, useState } from 'react';
import { validateBook, type Book } from '../shared/book';

export interface Account {
  email?: string;
  expiresAt?: number;
  signedIn: boolean;
  /** Google's sign-in script has loaded, so the popup can open. */
  ready: boolean;
  busy: boolean;
  error: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
}

interface Props {
  book: Book | null;
  onImport: (book: Book) => Promise<void>;
  onRemove: () => void;
  onClose?: () => void;
  /** Present when the app is built to load the book from Drive behind Google sign-in. */
  account?: Account;
}

function AccountCard({ account, hasBook }: { account: Account; hasBook: boolean }) {
  if (account.signedIn) {
    return (
      <div className="card">
        <h2>Signed in</h2>
        <p>
          {account.email ? <strong>{account.email}</strong> : 'Signed in'}
          {account.expiresAt && <span className="muted"> · until {new Date(account.expiresAt).toLocaleDateString()}</span>}
        </p>
        <p className="muted">Your book loads from Google Drive and updates when a new version is uploaded there.</p>
        {account.error && <p className="error">{account.error}</p>}
        <button type="button" onClick={() => confirm('Sign out and remove the book from this browser?') && account.onSignOut()}>
          Sign out
        </button>
      </div>
    );
  }
  return (
    <div className="card intro">
      <h2>{hasBook ? 'Signed out' : 'Sign in to load your courses'}</h2>
      <p>
        Chessly Explorer shows what your Chessly opening courses play in any position you set up or reach, with the course’s explanation. Sign
        in with your Google account to load your course book.
      </p>
      <button type="button" className="primary" onClick={account.onSignIn} disabled={!account.ready || account.busy}>
        {account.busy ? 'Signing in…' : account.ready ? 'Sign in with Google' : 'Loading sign-in…'}
      </button>
      {account.error && (
        <p className="error" role="alert">
          {account.error}
        </p>
      )}
    </div>
  );
}

const base = import.meta.env.BASE_URL;

/** A javascript: link must be set outside React, which refuses to render javascript: URLs. */
function BookmarkletLink() {
  const a = useRef<HTMLAnchorElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    fetch(`${base}exporter/bookmarklet.txt`)
      .then(r => (r.ok ? r.text() : Promise.reject()))
      .then(code => {
        if (!code.startsWith('javascript:') || !a.current) return;
        a.current.setAttribute('href', code);
        setReady(true);
      })
      .catch(() => setReady(false));
  }, []);
  return (
    <a ref={a} className={`bookmarklet ${ready ? '' : 'disabled'}`} onClick={e => e.preventDefault()} title="Drag me to your bookmarks bar">
      ♞ Export Chessly book
    </a>
  );
}

function CopySnippet() {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          const code = await (await fetch(`${base}exporter/console-snippet.js`)).text();
          await navigator.clipboard.writeText(code);
          setState('copied');
        } catch {
          setState('failed');
        }
      }}
    >
      {state === 'copied' ? 'Copied ✓' : state === 'failed' ? 'Copy failed' : 'Copy console snippet'}
    </button>
  );
}

export function ImportScreen({ book, onImport, onRemove, onClose, account }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);

  const load = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      let data: unknown;
      try {
        data = JSON.parse(await file.text());
      } catch {
        throw new Error('That file is not valid JSON.');
      }
      const problem = validateBook(data);
      if (problem) throw new Error(problem);
      await onImport(data as Book);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="import-screen">
      {account && <AccountCard account={account} hasBook={!!book} />}
      {book ? (
        <div className="card">
          <h2>Your book</h2>
          <p>
            {book.courses.length} course{book.courses.length === 1 ? '' : 's'}, {book.studies.length} studies, {Object.keys(book.positions).length} positions.
            <br />
            Exported from Chessly on <strong>{new Date(book.exportedAt).toLocaleString()}</strong>.
          </p>
          <div className="row">
            {onClose && (
              <button type="button" className="primary" onClick={onClose}>
                Back to the board
              </button>
            )}
            <button type="button" onClick={() => confirm('Remove the imported book from this browser?') && onRemove()}>
              Remove book
            </button>
          </div>
        </div>
      ) : account ? null : (
        <div className="card intro">
          <h2>No courses imported yet</h2>
          <p>
            Chessly Explorer shows what your Chessly opening courses play in any position you set up or reach, with the course’s explanation. It needs
            a one-time export of your course data, made in your own logged-in browser:
          </p>
        </div>
      )}

      <div className="card">
        <h2>{book || account ? 'Update from Chessly' : '1. Export from Chessly'}</h2>
        <ol>
          <li>
            Drag this link to your bookmarks bar: <BookmarkletLink />
          </li>
          <li>Open chessly.com and log in.</li>
          <li>Click the bookmark, choose your courses and press Export. It downloads <code>chessly-book.json</code>.</li>
          {account && (
            <li>
              In Google Drive, upload it over the existing book with <strong>Manage versions → Upload new version</strong>. Every device picks it up
              on its next start.
            </li>
          )}
        </ol>
        <p className="muted">
          No bookmarks bar (e.g. on a phone)? On chessly.com open the browser’s developer console and paste the snippet: <CopySnippet />
        </p>
        <p className="muted">
          The exporter only reads course moves and comments; it doesn’t touch your progress. The file contains paid course content — keep it to
          yourself.
        </p>
      </div>

      <div
        className={`card dropzone ${drag ? 'drag' : ''}`}
        onDragOver={e => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={e => {
          e.preventDefault();
          setDrag(false);
          load(e.dataTransfer.files[0]);
        }}
      >
        <h2>{account ? 'Or load a file on this device only' : book ? 'Replace with a new export' : '2. Import the file'}</h2>
        <p>Drop chessly-book.json here, or</p>
        <label className="file-button">
          <input type="file" accept=".json,application/json" onChange={e => load(e.target.files?.[0])} disabled={busy} data-testid="book-file" />
          Choose file…
        </label>
        {busy && <p>Importing…</p>}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <p className="muted">The book is stored only in this browser (IndexedDB) and works offline afterwards.</p>
      </div>
    </div>
  );
}
