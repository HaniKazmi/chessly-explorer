# chessly-explorer

Look up the next move from your Chessly opening courses **by position**.

Set up any position by hand (or play/paste moves) and see what your
[Chessly](https://chessly.com) courses play there, with the course's explanation
inline. Because lookup is by position rather than move order, transpositions just
work. A bookmarklet exports your course data from chessly.com into a local file
that the app imports.

Everything runs in your browser. There is no backend, and your course data never
leaves your machine.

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
- **Offline / phone** – installable PWA; the book is stored in IndexedDB.

## Setup

Requires Node 20+.

```sh
npm install
npm run dev        # http://localhost:5173 (builds the bookmarklet first)
```

Other scripts:

```sh
npm test           # unit tests (Vitest)
npm run test:e2e   # Playwright: smoke test + bookmarklet export against mocked APIs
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
4. In the app, choose or drop that file on the import screen (**Book** in the
   header once something is imported). Re-export and import again whenever your
   courses change.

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

## The book in this repo

`data/chessly-book.json` is the book the app ships with: every device that opens
the app gets the courses without importing anything. On each start the app
checks the deployed `book.json` (a 304 when nothing changed) and keeps whichever
book was exported later, its stored copy or the deployed one. A manual import
on the **Book** screen still works and wins until a newer deploy.

To refresh it after Chessly adds or changes courses:

```sh
# run the bookmarklet on chessly.com, then:
npm run book:add -- ~/Downloads/chessly-book.json
git add data/chessly-book.json && git commit -m "Update course book"
```

`book:add` refuses an export in which any study came back empty (a failed
download during export) unless you pass `--allow-missing`, and prints the
course, study and position counts before and after.

## Privacy

The book is paid course content. It is committed only because this repository
is private; making the repository public, or adding collaborators, shares it.
`.gitignore` keeps every other `chessly-book.json` / `*.book.json` out, so stray
exports in the working tree aren't committed by accident.

A build includes the book as `book.json` whenever `data/chessly-book.json`
exists, so **anyone who can reach a deployment can download the course
content**. Put any deployment behind access control (below).

## Hosting

The build is a static site with relative paths, so it works from any folder.

- **Locally**: `npm run build && npm run preview`, or serve `dist/` with any static
  server (`npx serve dist`).
- **Cloudflare Pages**: create a Pages project from this repo with build command
  `npm run build` and output directory `dist`. (Or `npx wrangler pages deploy dist`.)
  Then, before sharing the URL anywhere, protect it with **Cloudflare Access**
  (Zero Trust → Access → Applications → add a self-hosted application for the
  `*.pages.dev` hostname and its preview subdomains, with a policy allowing only
  your email). Access is free for up to 50 users, and the app works unchanged
  behind it: phones sign in once with an emailed code.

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
[chessops](https://github.com/niklasf/chessops), both **GPL-3.0**; the app bundle is
therefore GPL-3.0-or-later.
