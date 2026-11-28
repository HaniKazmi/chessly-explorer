import { createStore, del, get, set, values } from 'idb-keyval';
import { INITIAL_FEN } from 'chessops/fen';
import { ChildNode, makePgn, Node, type PgnNodeData } from 'chessops/pgn';
import type { Color } from '../shared/book';
import { positionFromFen } from './chess';
import { loadPref, savePref } from './storage';
import { mainlineFrom, moveLabel, type GameTree } from './tree';

export interface Analysis {
  tree: GameTree;
  /** The node being looked at, so a loaded analysis opens where it was left. */
  current: string;
  orientation: Color;
}

export interface SavedAnalysis extends Analysis {
  id: string;
  name: string;
  /** ISO timestamp. */
  savedAt: string;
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

export async function listAnalyses(): Promise<SavedAnalysis[]> {
  const all = (await values<SavedAnalysis>(store())).filter(a => isAnalysis(a) && typeof a.id === 'string');
  return all.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export const getAnalysis = async (id: string) => {
  const a = await get<SavedAnalysis>(id, store());
  return isAnalysis(a) ? a : undefined;
};

export async function saveAnalysis(a: Omit<SavedAnalysis, 'id' | 'savedAt'> & { id?: string }): Promise<SavedAnalysis> {
  const saved: SavedAnalysis = { ...a, id: a.id ?? crypto.randomUUID(), savedAt: new Date().toISOString() };
  await set(saved.id, saved, store());
  return saved;
}

export const deleteAnalysis = (id: string) => del(id, store());

/**
 * The analysis on the board, kept across reloads. A phone discards a
 * background tab freely, and without this the next visit would start from an
 * empty board. `savedId` links it to the saved analysis it came from, so
 * unsaved changes can be told apart.
 */
export interface Working extends Analysis {
  savedId?: string;
}

const WORKING_KEY = 'workingAnalysis';

export function loadWorking(): Working | undefined {
  const w = loadPref<Working | null>(WORKING_KEY, null);
  return w && isAnalysis(w) ? w : undefined;
}

export const saveWorking = (w: Working) => savePref(WORKING_KEY, w);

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
