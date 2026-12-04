import { createStore, del, getMany, set, values } from 'idb-keyval';
import { INITIAL_FEN } from 'chessops/fen';
import { ChildNode, makePgn, Node, type PgnNodeData } from 'chessops/pgn';
import type { Color } from '../shared/book';
import { positionFromFen } from './chess';
import { loadPref, savePref } from './storage';
import { mainlineFrom, moveLabel, newTree, type GameTree } from './tree';

export interface Analysis {
  tree: GameTree;
  /** The node being looked at, so an analysis reopens where it was left. */
  current: string;
  orientation: Color;
}

/**
 * An analysis as kept on the device. Every one is saved as it changes; the
 * open ones are the tabs, and the rest can be reopened from the list.
 */
export interface StoredAnalysis extends Analysis {
  id: string;
  /** A name the user gave it; without one it goes by its opening moves. */
  name?: string;
  /** ISO timestamp of the last change to its moves or name. */
  updatedAt: string;
}

// One record per analysis in a store of its own, so saving one doesn't rewrite
// the others, and the book's multi-MB entry in the default store is never
// read or written along with them.
const store = () => createStore('chessly-explorer-analyses', 'analyses');

/** A tree read back from storage is trusted only if it still holds together. */
export function isAnalysis(a: unknown): a is Analysis {
  const x = a as Partial<Analysis> | null;
  const nodes = x?.tree?.nodes;
  if (!x || !nodes || typeof x.current !== 'string' || typeof x.tree!.root !== 'string') return false;
  // Every position is checked too: the board parses each node's FEN as it is
  // reached, and a bad one would crash it partway through the line.
  return (
    !!nodes[x.tree!.root] &&
    !!nodes[x.current] &&
    Object.values(nodes).every(n => n && Array.isArray(n.children) && n.children.every(c => !!nodes[c]) && !!positionFromFen(n.fen))
  );
}

/**
 * A stored record in the current shape, or undefined if it doesn't hold
 * together. Analyses saved before tabs carry `savedAt` rather than `updatedAt`.
 */
export function fromStored(a: unknown): StoredAnalysis | undefined {
  if (!isAnalysis(a)) return undefined;
  const x = a as Partial<StoredAnalysis> & { savedAt?: string };
  if (typeof x.id !== 'string') return undefined;
  return {
    id: x.id,
    name: typeof x.name === 'string' && x.name.trim() ? x.name : undefined,
    tree: x.tree!,
    current: x.current!,
    orientation: x.orientation === 'black' ? 'black' : 'white',
    updatedAt: x.updatedAt ?? x.savedAt ?? new Date(0).toISOString(),
  };
}

export function newAnalysis(fen = INITIAL_FEN, orientation: Color = 'white'): StoredAnalysis {
  const tree = newTree(fen);
  return { id: crypto.randomUUID(), tree, current: tree.root, orientation, updatedAt: new Date().toISOString() };
}

/** Nothing worth keeping: no moves and no name. Closing one forgets it. */
export const isBlank = (a: StoredAnalysis) => moveCount(a.tree) === 0 && !a.name;

export const displayName = (a: StoredAnalysis) => a.name?.trim() || defaultName(a.tree);

/**
 * What an analysis is called where it is listed, and a longer description for
 * a tooltip. The app names analyses without a name of their own after the
 * study they follow (see App), or else after their opening moves.
 */
export type Namer = (a: StoredAnalysis) => { name: string; detail?: string };

/** Every kept analysis, most recently changed first. Blank ones aren't listed. */
export async function listAnalyses(): Promise<StoredAnalysis[]> {
  const all = (await values(store())).map(fromStored).filter((a): a is StoredAnalysis => !!a && !isBlank(a));
  return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getAnalyses(ids: string[]): Promise<(StoredAnalysis | undefined)[]> {
  return ids.length ? (await getMany(ids, store())).map(fromStored) : [];
}

export const putAnalysis = (a: StoredAnalysis) => set(a.id, a, store());

export const deleteAnalysis = (id: string) => del(id, store());

/** The open tabs, in order, and the one in front. Small, so kept in localStorage. */
export interface TabList {
  order: string[];
  active: string;
}

const TABS_KEY = 'tabs';

export function loadTabList(): TabList | undefined {
  const t = loadPref<TabList | null>(TABS_KEY, null);
  return t && Array.isArray(t.order) && t.order.every(id => typeof id === 'string') && typeof t.active === 'string' ? t : undefined;
}

export const saveTabList = (t: TabList) => savePref(TABS_KEY, t);

/**
 * Before tabs there was one analysis on the board, kept in localStorage, and
 * `savedId` linked it to the saved analysis it came from.
 */
const WORKING_KEY = 'workingAnalysis';

/**
 * Turns the old single board into the first tab: the saved analysis it came
 * from when unchanged, otherwise an analysis of its own, so neither the saved
 * version nor the changes since are lost.
 */
export async function migrateWorking(): Promise<StoredAnalysis | undefined> {
  const w = loadPref<(Analysis & { savedId?: string }) | null>(WORKING_KEY, null);
  if (!w || !isAnalysis(w)) return undefined;
  const [saved] = w.savedId ? await getAnalyses([w.savedId]) : [];
  let a: StoredAnalysis;
  if (saved && sameTree(saved.tree, w.tree)) a = { ...saved, current: w.current, orientation: w.orientation };
  else {
    a = { ...newAnalysis(), tree: w.tree, current: w.current, orientation: w.orientation === 'black' ? 'black' : 'white' };
    if (saved) a.name = `${displayName(saved)} (edited)`;
  }
  await putAnalysis(a);
  try {
    localStorage.removeItem(`chessly-explorer:${WORKING_KEY}`);
  } catch {
    // Left behind, it is only read when there is no tab list.
  }
  return a;
}

/** Same moves from the same start; where the user is looking doesn't count as a change. */
export const sameTree = (a: GameTree, b: GameTree) => JSON.stringify(a) === JSON.stringify(b);

export const moveCount = (tree: GameTree) => Object.keys(tree.nodes).length - 1;

/** A name to start from: the opening moves of the main line, or "From FEN …" for a bare position. */
export function defaultName(tree: GameTree): string {
  const main = mainlineFrom(tree, tree.root).slice(1);
  const line = main.slice(0, 8);
  if (line.length) return line.map((n, i) => moveLabel(n, i === 0)).join(' ') + (main.length > line.length ? ' …' : '');
  const fen = tree.nodes[tree.root].fen;
  return fen === INITIAL_FEN ? 'Starting position' : `Position ${fen.split(' ')[0]}`;
}

/** PGN with every variation, and the start position in a FEN header when it isn't the usual one. */
export function treeToPgn(tree: GameTree, name?: string): string {
  const root = tree.nodes[tree.root];
  const headers = new Map<string, string>([['Event', name || 'Chessly Explorer analysis']]);
  const start = positionFromFen(root.fen);
  const standard = root.fen.split(' ').slice(0, 4).join(' ') === INITIAL_FEN.split(' ').slice(0, 4).join(' ');
  if (start && !standard) {
    headers.set('SetUp', '1');
    headers.set('FEN', root.fen);
  }
  const build = (id: string, into: Node<PgnNodeData>) => {
    for (const childId of tree.nodes[id].children) {
      const child = new ChildNode<PgnNodeData>({ san: tree.nodes[childId].san! });
      into.children.push(child);
      build(childId, child);
    }
  };
  const moves = new Node<PgnNodeData>();
  build(tree.root, moves);
  return makePgn({ headers, moves });
}

/** File name for a downloaded PGN, from the analysis name. */
export const pgnFileName = (name: string) => `${name.replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'analysis'}.pgn`;
