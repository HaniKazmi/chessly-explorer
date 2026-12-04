import { createElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Config } from 'chessground/config';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import { chessgroundDests } from 'chessops/compat';
import { INITIAL_FEN } from 'chessops/fen';
import type { NormalMove, Role, SquareName } from 'chessops/types';
import { defaultName, deleteAnalysis, newAnalysis, putAnalysis, sameTree, saveTabList, type Namer, type StoredAnalysis } from './lib/analyses';
import { BookIndex, lineName, type ActiveCourses, type StudyRef } from './lib/bookIndex';
import { arrowSquares, moveFromSquares, needsPromotion, positionFromFen, positionKey, resolveBookMove } from './lib/chess';
import { bookStatus, firstDeviations, type LineStep } from './lib/deviation';
import { engineMove } from './lib/engine';
import { editorStateFromFen, type EditorState } from './lib/editorSetup';
import { prepareSignIn, requestAccessToken } from './lib/googleSignIn';
import {
  clearSession,
  createSession,
  fetchRemoteBook,
  GOOGLE_CLIENT_ID,
  loadEtag,
  loadSession,
  newerBook,
  REMOTE_CONFIGURED,
  saveEtag,
  saveSession,
  sessionEmail,
  type Session,
} from './lib/remoteBook';
import { clearBook, loadBook, loadPref, saveBook, savePref } from './lib/storage';
import { activeTab, closeTab, openTab, restoreTabs, updateActive, type Tabs } from './lib/tabs';
import { addMove, deleteNode, lineThrough, mainlineFrom, moveLabel, newTree, pathTo, promote, type GameTree, type MoveNode } from './lib/tree';
import { validateBook, type Book, type Color } from './shared/book';
import { AnalysesDialog } from './components/AnalysesDialog';
import { Chessboard } from './components/Chessboard';
import { Candidates, GameCheck, OutOfBook, Transpositions, WhyThatMove } from './components/CoursePanel';
import { CourseFilter } from './components/CourseFilter';
import { EnginePanel, useEngine } from './components/EnginePanel';
import { Editor } from './components/Editor';
import { ImportScreen } from './components/ImportScreen';
import { MoveTree } from './components/MoveTree';
import { PasteDialog } from './components/PasteDialog';
import { TabStrip } from './components/TabStrip';

const SQUARE = /^[a-h][1-8]$/;
const PROMOTION_ROLES: Role[] = ['queen', 'rook', 'bishop', 'knight'];

const toSteps = (nodes: MoveNode[]): LineStep[] =>
  nodes.map((n, i) => {
    const pos = positionFromFen(n.fen)!;
    return { key: positionKey(pos), turn: pos.turn, fullmoves: pos.fullmoves, san: nodes[i + 1]?.san ?? undefined };
  });

/** Position keys along a tree's main line, from its start. */
const mainlineKeys = (tree: GameTree) => mainlineFrom(tree, tree.root).map(n => positionKey(positionFromFen(n.fen)!));

function marksToShapes(marks: { opportunities: string[]; threats: string[] } | undefined, arrows: boolean): DrawShape[] {
  if (!marks) return [];
  const out: DrawShape[] = [];
  for (const [list, brush] of [
    [marks.opportunities, 'opportunity'],
    [marks.threats, 'threat'],
  ] as const) {
    for (const m of list) {
      if (arrows) {
        const [orig, dest] = m.split('-');
        if (SQUARE.test(orig) && SQUARE.test(dest) && orig !== dest) out.push({ orig: orig as Key, dest: dest as Key, brush });
      } else if (SQUARE.test(m)) out.push({ orig: m as Key, brush });
    }
  }
  return out;
}

export function App() {
  const [book, setBook] = useState<Book | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [inactive, setInactive] = useState<string[]>(() => loadPref('inactiveCourses', []));
  const [mode, setMode] = useState<'play' | 'edit'>('play');
  // Each open analysis is a tab, saved as it changes (see lib/tabs). Null until
  // the last visit's tabs are read back.
  const [tabs, setTabs] = useState<Tabs | null>(null);
  // Stands in for the board until then, so the hooks below always have one.
  const [placeholder] = useState(() => newAnalysis());
  const tab = tabs ? activeTab(tabs) : placeholder;
  const { tree, current, orientation } = tab;
  const [editor, setEditor] = useState<EditorState>(() => editorStateFromFen(INITIAL_FEN));
  const [analysesOpen, setAnalysesOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showMarks, setShowMarks] = useState<boolean>(() => loadPref('showMarks', true));
  const [engineOn, setEngineOn] = useState<boolean>(() => loadPref('engine', false));
  /** A position the courses cover that the user asked the engine about anyway. */
  const [engineAnyway, setEngineAnyway] = useState<string | null>(null);
  const [paste, setPaste] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [promotion, setPromotion] = useState<{ orig: SquareName; dest: SquareName } | null>(null);
  // Bumped to force the board back to the tree's position (e.g. after a cancelled promotion).
  const [boardNonce, setBoardNonce] = useState(0);

  useEffect(() => {
    restoreTabs().then(setTabs);
  }, []);

  // Every change is saved as it happens: a phone discards a background tab
  // freely, and there is no Save to forget. Only tabs that changed are
  // written, and only a change to the moves or the name counts as an update.
  const persisted = useRef<Record<string, StoredAnalysis>>({});
  useEffect(() => {
    if (!tabs) return;
    saveTabList({ order: tabs.order, active: tabs.active });
    const was = persisted.current;
    const now: Record<string, StoredAnalysis> = {};
    for (const a of Object.values(tabs.byId)) {
      const prev = was[a.id];
      if (prev && prev.tree === a.tree && prev.current === a.current && prev.orientation === a.orientation && prev.name === a.name) {
        now[a.id] = prev;
        continue;
      }
      const changed = prev && (prev.name !== a.name || (prev.tree !== a.tree && !sameTree(prev.tree, a.tree)));
      const rec = prev ? { ...a, updatedAt: changed ? new Date().toISOString() : prev.updatedAt } : a;
      now[a.id] = rec;
      putAnalysis(rec).catch(() => undefined);
    }
    persisted.current = now;
  }, [tabs]);

  /** Changes the analysis in front. */
  const update = useCallback((fn: (a: StoredAnalysis) => StoredAnalysis) => setTabs(t => t && updateActive(t, fn)), []);
  const setTree = (tree: GameTree) => update(a => ({ ...a, tree }));
  const setCurrent = useCallback((current: string) => update(a => ({ ...a, current })), [update]);
  const setOrientation = useCallback(
    (o: Color | ((o: Color) => Color)) => update(a => ({ ...a, orientation: typeof o === 'function' ? o(a.orientation) : o })),
    [update],
  );

  const [session, setSession] = useState<Session | undefined>(() => (REMOTE_CONFIGURED ? loadSession() : undefined));
  const [signInReady, setSignInReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [remoteError, setRemoteError] = useState<string | null>(null);

  useEffect(() => {
    const stored = loadBook()
      .then(b => (b && !validateBook(b) ? b : undefined))
      .catch(() => undefined);
    // A stored book shows at once; the one from Drive replaces it when newer.
    // Without a stored book, wait for Drive rather than flashing the import
    // screen.
    stored.then(b => {
      if (b) setBook(b);
      if (b || !session) setLoaded(true);
    });
    if (!session) return;
    let cancelled = false;
    stored
      // Only claim to hold a version when there is a stored copy: storage can
      // be cleared under the remembered ETag, and a 304 would then leave the
      // device with no book at all.
      .then(async s => [s, await fetchRemoteBook(session, s ? loadEtag() : undefined)] as const)
      .then(async ([s, r]) => {
        if (cancelled) return;
        if (r.kind === 'book') {
          const pick = newerBook(s, r.book);
          if (pick && pick !== s) {
            setBook(pick);
            await saveBook(pick).catch(() => undefined);
          }
          saveEtag(r.etag);
          setRemoteError(null);
        } else if (r.kind === 'signed-out') {
          clearSession();
          setSession(undefined);
          setAuthError('Your sign-in has expired. Sign in again to get book updates.');
        } else if (r.kind === 'error') setRemoteError(r.message);
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [session]);

  // The popup has to open straight from the click, so GIS is loaded ahead of
  // it, and only while there is no session to use.
  useEffect(() => {
    if (!REMOTE_CONFIGURED || session) return;
    prepareSignIn(GOOGLE_CLIENT_ID!).then(
      () => setSignInReady(true),
      (e: Error) => setAuthError(e.message),
    );
  }, [session]);

  const signIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      // Called before any await, so the popup still counts as following the click.
      const token = requestAccessToken();
      const s = await createSession(await token);
      saveSession(s);
      setSession(s);
    } catch (e) {
      setAuthError(e instanceof Error ? e.message : String(e));
    } finally {
      setSigningIn(false);
    }
  };

  const signOut = async () => {
    clearSession();
    setSession(undefined);
    // The book came with the sign-in, so it leaves with it.
    await clearBook().catch(() => undefined);
    saveEtag(undefined);
    setBook(null);
  };

  const index = useMemo(() => (book ? new BookIndex(book) : null), [book]);
  const active: ActiveCourses = useMemo(
    () => (index ? new Set(index.courses.filter(c => !inactive.includes(c.id)).map(c => c.id)) : undefined),
    [index, inactive],
  );

  // Analyses without a name of their own go by the course and chapter of the
  // study they follow in the active courses, or else by their opening moves. Worked out once per tree.
  const namer = useMemo<Namer>(() => {
    const matches = new WeakMap<GameTree, StudyRef[]>();
    return a => {
      const own = a.name?.trim();
      if (own) return { name: own };
      let studies = matches.get(a.tree);
      if (!studies) matches.set(a.tree, (studies = index?.bestStudies(mainlineKeys(a.tree), active) ?? []));
      const moves = defaultName(a.tree);
      // The board's orientation says which side is being analysed.
      const name = lineName(studies, a.orientation);
      if (!name) return { name: moves };
      const shown = studies.slice(0, 3).map(r => `${r.course.name} › ${r.chapter.name} › ${r.study.name.trim()}`);
      if (studies.length > 3) shown.push(`and ${studies.length - 3} more studies`);
      return { name, detail: [...shown, moves].join('\n') };
    };
  }, [index, active]);

  const activeColors = useMemo(() => [...new Set(index?.courses.filter(c => active?.has(c.id)).map(c => c.color))].sort().join(','), [index, active]);
  const tabsReady = !!tabs;
  useEffect(() => {
    if (tabsReady && (activeColors === 'white' || activeColors === 'black')) setOrientation(activeColors);
  }, [activeColors, tabsReady, setOrientation]);

  const node = tree.nodes[current];
  const pos = useMemo(() => positionFromFen(node.fen)!, [node.fen]);
  const key = useMemo(() => positionKey(pos), [pos]);
  const path = useMemo(() => pathTo(tree, current), [tree, current]);
  const line = useMemo(() => lineThrough(tree, current), [tree, current]);

  const groups = useMemo(() => index?.candidates(key, pos.turn, active) ?? [], [index, key, pos, active]);
  const inactiveGroups = useMemo(
    () => (index && active ? index.candidates(key, pos.turn, undefined).filter(g => !active.has(g.course.id)) : []),
    [index, key, pos, active],
  );
  const comments = useMemo(() => index?.comments(key, active) ?? [], [index, key, active]);
  const shownInline = useMemo(
    () => new Set(groups.flatMap(g => g.candidates.flatMap(c => c.comments.map(cm => cm.text)))),
    [groups],
  );
  const status = useMemo(() => (index ? bookStatus(toSteps(path), index, active) : ({ kind: 'in-book' } as const)), [index, path, active]);
  const devs = useMemo(() => (index ? firstDeviations(toSteps(line), index, active) : {}), [index, line, active]);
  const deviationMarks = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of Object.values(devs)) {
      const n = line[d.index + 1];
      if (n) m.set(n.id, `Left the active courses here (they have ${[...new Set(d.expected.flatMap(g => g.candidates.map(c => c.san)))].join(', ')})`);
    }
    return m;
  }, [devs, line]);

  const playMove = useCallback(
    (move: NormalMove) => {
      const r = addMove(tree, current, pos, move);
      update(a => ({ ...a, tree: r.tree, current: r.id }));
    },
    [tree, current, pos, update],
  );
  const playRef = useRef(playMove);
  playRef.current = playMove;
  const posRef = useRef(pos);
  posRef.current = pos;

  // Stockfish, when switched on, where the active courses have no move (or
  // when asked anyway), and not while the position editor is open.
  const over = pos.isCheckmate() ? 'Checkmate.' : pos.isStalemate() ? 'Stalemate.' : pos.isInsufficientMaterial() ? 'Draw: neither side can mate.' : undefined;
  const covered = groups.length > 0 && engineAnyway !== key;
  const engine = useEngine(engineOn && !over && !covered && mode === 'play' ? node.fen : null, pos.turn);

  /** Plays engine moves (UCI) from the current position, as far as they stay legal. */
  const playLine = (ucis: string[]) =>
    update(a => {
      let { tree, current } = a;
      for (const uci of ucis) {
        const p = positionFromFen(tree.nodes[current].fen)!;
        const m = engineMove(p, uci);
        if (!m) break;
        ({ tree, id: current } = addMove(tree, current, p, m));
      }
      return { ...a, tree, current };
    });

  const playBookMove = (san: string, next: string) => {
    const m = resolveBookMove(pos, san, next);
    if (m) playMove(m);
  };

  const shapes = useMemo(() => {
    const out: DrawShape[] = [];
    const seen = new Set<string>();
    for (const g of groups)
      for (const c of g.candidates) {
        const m = resolveBookMove(pos, c.san, c.next);
        if (!m) continue;
        const [orig, dest] = arrowSquares(pos, m);
        const brush = g.mine ? 'mine' : 'theirs';
        if (seen.has(orig + dest + brush)) continue;
        seen.add(orig + dest + brush);
        out.push({ orig, dest, brush });
      }
    if (showMarks)
      for (const c of comments) out.push(...marksToShapes(c.arrows, true), ...marksToShapes(c.highlights, false));
    const best = engine.lines[0]?.pv[0];
    const m = best && engineMove(pos, best);
    if (m) {
      const [orig, dest] = arrowSquares(pos, m);
      out.push({ orig, dest, brush: 'engine' });
    }
    return out;
  }, [groups, comments, pos, showMarks, engine.lines]);

  const config = useMemo<Config>(
    () => ({
      fen: node.fen,
      orientation,
      turnColor: pos.turn,
      check: pos.isCheck(),
      lastMove: node.uci ? ([node.uci.slice(0, 2), node.uci.slice(2, 4)] as Key[]) : undefined,
      movable: {
        free: false,
        // Either side may move: the user explores both their moves and the opponent's.
        color: pos.turn,
        dests: chessgroundDests(pos),
        showDests: true,
        events: {
          after: (orig, dest) => {
            const p = posRef.current;
            if (needsPromotion(p, orig as SquareName, dest as SquareName)) setPromotion({ orig: orig as SquareName, dest: dest as SquareName });
            else playRef.current(moveFromSquares(p, orig as SquareName, dest as SquareName));
          },
        },
      },
      premovable: { enabled: false },
      drawable: { autoShapes: shapes },
    }),
    // boardNonce is otherwise unused: bumping it yields a new config object,
    // which makes chessground snap back to the tree's position.
    [node.fen, node.uci, orientation, pos, shapes, boardNonce],
  );

  // Keyboard navigation through the move tree.
  const navRef = useRef({ tree, current });
  navRef.current = { tree, current };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const { tree, current } = navRef.current;
      const n = tree.nodes[current];
      let next: string | undefined;
      if (e.key === 'ArrowLeft') next = n.parent ?? undefined;
      else if (e.key === 'ArrowRight') next = n.children[0];
      else if (e.key === 'ArrowUp' || e.key === 'Home') next = tree.root;
      else if (e.key === 'ArrowDown' || e.key === 'End') next = mainlineFrom(tree, current).at(-1)?.id;
      if (next && next !== current) {
        e.preventDefault();
        setCurrent(next);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setCurrent]);

  /** Applies a change to the tab list, forgetting a blank tab it dropped. */
  const changeTabs = ({ tabs: next, dropped }: { tabs: Tabs; dropped?: string }) => {
    if (dropped) deleteAnalysis(dropped).catch(() => undefined);
    setTabs(next);
    setPromotion(null);
    setMode('play');
  };

  /** Brings an analysis to the front, in its own tab (see openTab). */
  const open = (a: StoredAnalysis) => tabs && changeTabs(openTab(tabs, a));

  /** A new analysis of `t`, so whatever is on the board now is kept in its tab. */
  const openTree = (t: GameTree, at: string = t.root) => open({ ...newAnalysis(), tree: t, current: at, orientation });

  const selectTab = (id: string) => tabs && id !== tabs.active && changeTabs({ tabs: { ...tabs, active: id } });

  const closeTabById = (id: string) => tabs && changeTabs(closeTab(tabs, id, () => newAnalysis(INITIAL_FEN, orientation)));

  const startEdit = () => {
    setEditor(editorStateFromFen(node.fen));
    setMode('edit');
  };

  const finishEdit = (fen: string) => {
    const edited = positionFromFen(fen);
    // Unchanged position: keep the tree and the place in it.
    if (edited && positionKey(edited) === key) setMode('play');
    else openTree(newTree(fen));
  };

  const importBook = async (b: Book) => {
    await saveBook(b);
    setBook(b);
    setShowImport(false);
  };

  const removeBook = async () => {
    await clearBook();
    saveEtag(undefined);
    setBook(null);
  };

  const setInactivePersist = (ids: string[]) => {
    setInactive(ids);
    savePref('inactiveCourses', ids);
  };

  if (!loaded || !tabs) return <div className="loading">Loading…</div>;

  const actions = (
    <>
      <button type="button" onClick={() => setPaste(true)}>
        Paste
      </button>
      <button type="button" onClick={() => setAnalysesOpen(true)}>
        Analyses
      </button>
      <button type="button" onClick={() => setFilterOpen(o => !o)} aria-expanded={filterOpen}>
        Courses {active ? `${active.size}/${index!.courses.length}` : ''}
      </button>
      <button type="button" onClick={() => setShowImport(true)}>
        Book
      </button>
      {REMOTE_CONFIGURED && !session && (
        <button type="button" className="primary" onClick={signIn} disabled={!signInReady || signingIn} title="Sign in to get book updates">
          Sign in
        </button>
      )}
    </>
  );

  const header = (
    <header className="app-header">
      <h1>Chessly Explorer</h1>
      {book && !showImport && (
        <>
          <div className="segmented" role="group" aria-label="Mode">
            <button type="button" className={mode === 'play' ? 'active' : ''} onClick={() => setMode('play')}>
              Explore
            </button>
            <button type="button" className={mode === 'edit' ? 'active' : ''} onClick={() => (mode === 'edit' ? undefined : startEdit())}>
              Edit<span className="wide-only"> position</span>
            </button>
          </div>
          {/* Inline on wide screens; behind the menu button on phones. */}
          <button type="button" className="menu-toggle" aria-label="Menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(o => !o)}>
            ☰
          </button>
          {menuOpen && <div className="menu-backdrop" onClick={() => setMenuOpen(false)} />}
          <nav className={`actions ${menuOpen ? 'open' : ''}`} onClick={() => setMenuOpen(false)}>
            {actions}
          </nav>
          {filterOpen && index && <CourseFilter courses={index.courses} inactive={inactive} onChange={setInactivePersist} onClose={() => setFilterOpen(false)} />}
        </>
      )}
    </header>
  );

  if (!book || !index || showImport) {
    return (
      <div className="app">
        {header}
        <ImportScreen
          book={book}
          onImport={importBook}
          onRemove={removeBook}
          onClose={book ? () => setShowImport(false) : undefined}
          account={
            REMOTE_CONFIGURED
              ? {
                  email: session ? sessionEmail(session) : undefined,
                  expiresAt: session?.expiresAt,
                  signedIn: !!session,
                  ready: signInReady,
                  busy: signingIn,
                  error: authError ?? remoteError,
                  onSignIn: signIn,
                  onSignOut: signOut,
                }
              : undefined
          }
        />
      </div>
    );
  }

  if (mode === 'edit') {
    return (
      <div className="app">
        {header}
        <Editor
          state={editor}
          onChange={setEditor}
          orientation={orientation}
          onFlip={() => setOrientation(o => (o === 'white' ? 'black' : 'white'))}
          onPlay={finishEdit}
          onCancel={() => setMode('play')}
        />
      </div>
    );
  }

  const go = (id: string | undefined) => id && setCurrent(id);

  return (
    <div className="app">
      {header}
      <TabStrip tabs={tabs} namer={namer} onSelect={selectTab} onClose={closeTabById} onNew={() => openTree(newTree(INITIAL_FEN))} />
      <div className="layout explore-layout">
        <section className="board-col">
          <div className="board-wrap">
            <Chessboard config={config} />
            {promotion && (
              <div className="promotion" role="dialog" aria-label="Choose promotion piece">
                <div className="cg-wrap promotion-choices">
                  {PROMOTION_ROLES.map(role => (
                    <button
                      key={role}
                      type="button"
                      title={role}
                      onClick={() => {
                        playMove(moveFromSquares(pos, promotion.orig, promotion.dest, role));
                        setPromotion(null);
                      }}
                    >
                      {createElement('piece', { className: `${pos.turn} ${role}` })}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    setPromotion(null);
                    setBoardNonce(n => n + 1);
                  }}
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
          <div className="toolbar">
            <button type="button" title="Start (↑)" onClick={() => go(tree.root)}>
              ⏮
            </button>
            <button type="button" title="Back (←)" onClick={() => go(node.parent ?? undefined)}>
              ◀
            </button>
            <span className="where" aria-live="polite">
              {node.san ? moveLabel(node, true) : 'Start'}
            </span>
            <button type="button" title="Forward (→)" onClick={() => go(node.children[0])}>
              ▶
            </button>
            <button type="button" title="End (↓)" onClick={() => go(mainlineFrom(tree, current).at(-1)?.id)}>
              ⏭
            </button>
            <button type="button" title="Flip board" onClick={() => setOrientation(o => (o === 'white' ? 'black' : 'white'))}>
              ⇅
            </button>
            <button type="button" className="wide-only" onClick={startEdit}>
              Edit
            </button>
          </div>
        </section>
        <section className="moves-col">
          <div className="card moves-card">
            <MoveTree tree={tree} current={current} onSelect={setCurrent} marks={deviationMarks} />
            {node.parent && (
              <div className="row small">
                {tree.nodes[node.parent].children[0] !== node.id && (
                  <button type="button" className="link" onClick={() => setTree(promote(tree, node.id))}>
                    Make main line
                  </button>
                )}
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    const parent = node.parent!;
                    setTree(deleteNode(tree, node.id));
                    setCurrent(parent);
                  }}
                >
                  Delete from here
                </button>
              </div>
            )}
          </div>
        </section>
        <section className="panel-col">
          {(authError ?? remoteError) && <div className="banner neutral">{authError ?? remoteError}</div>}
          {active && active.size === 0 && <div className="banner neutral">No courses are active. Choose some under “Courses”.</div>}
          <OutOfBook status={status} onJump={i => go(path[i]?.id)} />
          <Candidates groups={groups} inactive={inactiveGroups} onPlay={playBookMove} />
          <EnginePanel
            on={engineOn}
            onToggle={v => {
              setEngineOn(v);
              savePref('engine', v);
            }}
            over={over}
            covered={covered}
            onAnalyseAnyway={() => setEngineAnyway(key)}
            state={engine}
            onPlay={playLine}
          />
          <WhyThatMove
            lastMove={node.san}
            comments={comments}
            shownInline={shownInline}
            showMarks={showMarks}
            onToggleMarks={v => {
              setShowMarks(v);
              savePref('showMarks', v);
            }}
          />
          <Transpositions index={index} keyFen={key} active={active} />
          <GameCheck devs={devs} hasMoves={line.length > 1} onJump={i => go(line[i]?.id)} />
        </section>
      </div>
      {paste && (
        <PasteDialog
          // A pasted line is a way to reach a position, so land where it ends.
          onLoad={t => {
            openTree(t, mainlineFrom(t, t.root).at(-1)?.id ?? t.root);
            setPaste(false);
          }}
          onClose={() => setPaste(false)}
        />
      )}
      {analysesOpen && (
        <AnalysesDialog
          analysis={tab}
          open={tabs.byId}
          namer={namer}
          onRename={name => update(a => ({ ...a, name: name.trim() ? name : undefined }))}
          onOpen={a => {
            open(a);
            setAnalysesOpen(false);
          }}
          onDeleted={id => tabs.byId[id] && closeTabById(id)}
          onClose={() => setAnalysesOpen(false)}
        />
      )}
    </div>
  );
}
