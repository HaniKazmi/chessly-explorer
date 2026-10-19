import type { Chess } from 'chessops/chess';
import type { NormalMove } from 'chessops/types';
import { makeUci } from 'chessops/util';
import type { Color } from '../shared/book';
import { fenOf, play } from './chess';

export interface MoveNode {
  id: string;
  parent: string | null;
  /** Move that led here; null at the root. */
  san: string | null;
  uci: string | null;
  /** Full FEN of the position at this node. */
  fen: string;
  /** Who played `san`, and on which move number (for display). */
  color: Color | null;
  number: number;
  /** children[0] is the main continuation; the rest are variations. */
  children: string[];
}

export interface GameTree {
  root: string;
  nodes: Record<string, MoveNode>;
  nextId: number;
}

export function newTree(fen: string): GameTree {
  return { root: 'n0', nodes: { n0: { id: 'n0', parent: null, san: null, uci: null, fen, color: null, number: 0, children: [] } }, nextId: 1 };
}

/**
 * Plays `move` from node `parentId`. An existing child with the same move is
 * reused; otherwise the move becomes a new variation (appended), so playing a
 * different move never overwrites what's already there.
 */
export function addMove(tree: GameTree, parentId: string, pos: Chess, move: NormalMove): { tree: GameTree; id: string } {
  const parent = tree.nodes[parentId];
  const uci = makeUci(move);
  const existing = parent.children.find(c => tree.nodes[c].uci === uci);
  if (existing) return { tree, id: existing };
  const { san, after } = play(pos, move);
  const id = `n${tree.nextId}`;
  const node: MoveNode = { id, parent: parentId, san, uci, fen: fenOf(after), color: pos.turn, number: pos.fullmoves, children: [] };
  return {
    tree: { root: tree.root, nextId: tree.nextId + 1, nodes: { ...tree.nodes, [id]: node, [parentId]: { ...parent, children: [...parent.children, id] } } },
    id,
  };
}

/** Nodes from the root to `id`, inclusive. */
export function pathTo(tree: GameTree, id: string): MoveNode[] {
  const out: MoveNode[] = [];
  for (let n: MoveNode | undefined = tree.nodes[id]; n; n = n.parent ? tree.nodes[n.parent] : undefined) out.push(n);
  return out.reverse();
}

/** `id` followed by its main continuation to the end. */
export function mainlineFrom(tree: GameTree, id: string): MoveNode[] {
  const out: MoveNode[] = [];
  for (let n: MoveNode | undefined = tree.nodes[id]; n; n = n.children[0] ? tree.nodes[n.children[0]] : undefined) out.push(n);
  return out;
}

/** The path to `id` extended by its main continuation: the line being viewed. */
export function lineThrough(tree: GameTree, id: string): MoveNode[] {
  return [...pathTo(tree, id), ...mainlineFrom(tree, id).slice(1)];
}

/** Removes a node and its subtree. The root can't be deleted. */
export function deleteNode(tree: GameTree, id: string): GameTree {
  const node = tree.nodes[id];
  if (!node?.parent) return tree;
  const nodes = { ...tree.nodes };
  const drop = (nid: string) => {
    nodes[nid].children.forEach(drop);
    delete nodes[nid];
  };
  drop(id);
  const parent = nodes[node.parent];
  nodes[node.parent] = { ...parent, children: parent.children.filter(c => c !== id) };
  return { ...tree, nodes };
}

/** Moves a variation to be the main continuation of its parent. */
export function promote(tree: GameTree, id: string): GameTree {
  const node = tree.nodes[id];
  if (!node?.parent) return tree;
  const parent = tree.nodes[node.parent];
  return { ...tree, nodes: { ...tree.nodes, [parent.id]: { ...parent, children: [id, ...parent.children.filter(c => c !== id)] } } };
}

export const moveLabel = (n: MoveNode, forceNumber = false): string =>
  n.color === 'white' ? `${n.number}. ${n.san}` : forceNumber ? `${n.number}... ${n.san}` : `${n.san}`;
