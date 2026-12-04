# chessly-explorer

Look up the next move from your Chessly opening courses **by position**.

Set up any position by hand (or play/paste moves) and see what your
[Chessly](https://chessly.com) courses play there, with the course's explanation
inline. Because lookup is by position rather than move order, transpositions just
work. A bookmarklet exports your course data from chessly.com into a book file.

The site itself is public and holds no course content. The book lives in Google
Drive and is served by [Plot Device](https://github.com/HaniKazmi/plot-device)'s
sheets function to allowlisted Google accounts only: sign in with Google once a
month per device, and the app keeps a copy in IndexedDB so it works offline.

## Features

- **Board editor** – piece palettes (drag, or select and tap), start position,
  clear, flip, side to move, castling rights inferred from king/rook squares with
  override toggles, optional en-passant square, FEN field. Illegal setups are
  explained and can't be played from.
- **Explore** – legal moves for both sides from any position; moves form a
  branching tree (a different move creates a variation, nothing is overwritten);
  ←/→ to step, ↑/↓ (Home/End) to jump to start/end, click any move to jump.
- **Paste** a FEN, a move list or a PGN (variations are kept).
- **Course panel** for the current position:
  - candidate moves drawn as arrows – green when it's your course's side to move,
    blue for opponent replies the course covers;
  - each candidate with its explanation and where it's taught
    (course › chapter › study, linked to Chessly); click a move to play it;
  - courses that disagree are listed separately;
  - **Why that move?** – the comment for the current position with its
    threat/opportunity arrows and highlights (toggleable);
  - **out-of-book banner** – "You left *study* at 4. d3 — the course plays c3
    here", or the opponent's equivalent, with a jump-back button;
  - **transpositions** – every study containing the position;
  - **game check** – paste a game and see the first move where each side left
    the active courses (also flagged in the move list).
- **Repertoire filter** – choose the active courses (remembered); the board turns
  to your colour when only one colour is active; inactive courses' moves are listed
  greyed out.
- **Analysis tabs** – each analysis opens in a tab of its own, named after the
  course and chapter it follows in the active courses (preferring the courses for
  the side the board faces) until you name it (pasting a line,
  setting up a position or pressing + starts a new one), and every tab saves
  itself on the device as it changes: every variation, and where you were in
  it. Switch between tabs freely; closing one keeps it under “Analyses”, where
  it can be renamed, reopened, deleted, or copied or downloaded as PGN.
- **Engine** – switch on Stockfish (remembered) to see its three best lines,
  scored, where the active courses have no move, or anywhere with “Analyse
  anyway”. Click a move in a line to play the line up to it. It runs on the
  device (the lite WebAssembly build in `public/engine/`, downloaded only once
  switched on, then kept for offline use), to depth 18, and pauses while the app
  is in the background.
- **Phone layout** – one-row header with a menu, the course moves directly under
  the board, and the step buttons pinned to the bottom of the screen.
- **Google sign-in** – the book loads from Drive after signing in, and updates
  when a new version is uploaded there.
- **Offline / phone** – installable PWA; the book is stored in IndexedDB.

## Setup

Requires Node 20+.

```sh
npm install
npm run dev        # http://localhost:5173 (builds the bookmarklet first)
```

Without configuration the app loads books by file import only. To sign in and
load the book from Drive, put the two public build settings in `.env.local`:

```env
VITE_GOOGLE_CLIENT_ID=….apps.googleusercontent.com   # Plot Device's OAuth client
VITE_BOOK_URL=https://…                              # the sheets function's URL
```

`http://localhost:5173` must be an authorised JavaScript origin on the OAuth
client and in the function's `ALLOWED_ORIGINS` (both already are for Plot Device).

Other scripts:

```sh
npm test           # unit tests (Vitest)
npm run test:e2e   # Playwright: smoke test, sign-in flow and bookmarklet export, against stand-ins
npm run typecheck
npm run build      # bookmarklet + app → dist/
npm run preview    # serve dist/ locally
```

## Exporting your courses

`npm run build:bookmarklet` (run automatically by `dev` and `build`) writes:

- `public/exporter/bookmarklet.txt` – the bookmarklet (`javascript:` URL, ~45 KB)
- `public/exporter/console-snippet.js` – the same code to paste into the console

The app's import screen offers both: drag **♞ Export Chessly book** to your
bookmarks bar, or press **Copy console snippet**. (You can also create a bookmark
manually and paste the contents of `bookmarklet.txt` as its URL.)

Then:

1. Open [chessly.com](https://chessly.com) and log in.
2. Click the bookmark (or open the developer console and paste the snippet).
3. Pick the courses (all released courses are selected by default) and press
   **Export**. A full export of all 50 courses (535 studies) takes about 8 minutes.
   It downloads `chessly-book.json`; if your browser holds the download back,
   press **Save chessly-book.json** on the finished screen.
4. Check it and upload it to Drive (see [Updating the book](#updating-the-book)).
   To try an export on one device without uploading, the **Book** screen can also
   load the file directly.

The exporter only calls the read-only course endpoints (course list, course
outline, and each study's moves and comments), at most 3 requests at a time.
Chessly's API rate-limits in blocks: after ~125 requests it answers 503 to
everything for a while. Those 503s carry no CORS headers, so the browser sees a
network error. When that happens, the exporter pauses all requests together
and waits longer each time a request fails again, until the block lifts.
It never calls progress endpoints or opens lesson pages, so it doesn't register
practice sessions. It needs your logged-in chessly.com session because Chessly's
API authenticates by cookie.

If chessly.com ever blocks bookmarklets (some sites' Content Security Policy does),
use the console snippet.

## Updating the book

```sh
# run the bookmarklet on chessly.com, then:
npm run book:check -- ~/Downloads/chessly-book.json
```

`book:check` refuses an export in which any study came back empty (a failed
download during export) unless you pass `--allow-missing`. Then, in Google
Drive, open the existing book file and use **Manage versions → Upload new
version**: that keeps the file's id and its share with the function. Every
device picks up the new version on its next start; an unchanged book costs a
304. No commit or deploy is involved.

## Privacy

The book is paid course content, and this repository and its site are public, so
the book is never committed or built into the site. `.gitignore` keeps
`chessly-book.json` / `*.book.json` out of the tree.

It is served only by the sheets function, which checks each Google sign-in
against its client id and email allowlist before issuing a session, and checks
that session on every read. The Drive file is shared with the function's service
account alone. Signing out removes the stored copy from the browser.

## Hosting

The site deploys to GitHub Pages at `https://chess.hani.fyi` from
`.github/workflows/ci.yml` on every push to `main` that passes the unit and e2e
tests.

One-time setup:

1. **Repository settings → Pages**: Source **GitHub Actions**; custom domain
   `chess.hani.fyi`, then **Enforce HTTPS** once GitHub has issued the
   certificate. With an Actions deploy the domain lives in this setting alone (a
   `CNAME` file would be ignored). DNS: a `CNAME` record from `chess` to
   `hanikazmi.github.io`.
2. **Repository settings → Secrets and variables → Actions → Secrets**: add
   `VITE_GOOGLE_CLIENT_ID` (Plot Device's OAuth client id) and `VITE_BOOK_URL`
   (the sheets function's URL), the same values Plot Device's own secrets hold.
   The deploy refuses to run without them.
3. **Google Cloud → APIs & Services → Credentials → the OAuth client**: add
   `https://chess.hani.fyi` as an authorised JavaScript origin. The function's
   `ALLOWED_ORIGINS` (its `deploy.sh`) already lists it.
4. **The sheets function** (in Plot Device, `functions/sheets`): enable the Drive
   API, upload `chessly-book.json` to Drive and share it with the function's
   service account as Viewer, then redeploy with `BOOK_FILE_ID` set to the file's
   id. Its README has the commands.

The build is a static site with relative paths, so it also runs from any other
static host or locally (`npm run build && npm run preview`).

Service workers (offline support) need HTTPS or `localhost`.

## How it works

- **Book format** (`src/shared/book.ts`): course/chapter/study metadata plus
  `positions`, keyed by normalized FEN. Each position has `moves`
  (`{ [san]: { next, src } }`) and `comments` (`[{ text, arrows, highlights, src }]`),
  where `src` are indices into the `studies` table rather than repeated id triples,
  to keep the file small. Chessly comments while it's the course side's turn: the
  comment at a position explains the opponent's last move and what to play now
  (all 13,528 of the course side's moves in a full export have one at the position
  before the move; 23% have one after). So the app shows a course-side move's
  explanation from the position it's played from, and an opponent reply's from the
  position it leads to.
- **FEN normalization** (`src/shared/fen.ts`): the first four FEN fields, with the
  en-passant square kept only if an en-passant capture is legal. Chessly writes the
  ep square after every double push; Lichess, chess.com and chessops only when it's
  capturable. Without this, positions after a double pawn push would never match.
- Moves Chessly lists once per variation are deduplicated by SAN; identical comments
  from different studies are stored once.

## License

This project uses [chessground](https://github.com/lichess-org/chessground) and
[chessops](https://github.com/niklasf/chessops), both **GPL-3.0**, and ships
[Stockfish.js](https://github.com/nmrugg/stockfish.js) (**GPL-3.0**, see
`public/engine/README.md`); the app is therefore GPL-3.0-or-later.
