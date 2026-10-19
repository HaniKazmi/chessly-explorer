import type { ReactNode } from 'react';
import { moveLabel, type GameTree, type MoveNode } from '../lib/tree';

interface Props {
  tree: GameTree;
  current: string;
  onSelect: (id: string) => void;
  /** Node ids to flag, with a tooltip (game check deviations). */
  marks?: Map<string, string>;
}

/** PGN-style rendering: main line inline, variations in parentheses right after the move they replace. */
export function MoveTree({ tree, current, onSelect, marks }: Props) {
  const move = (n: MoveNode, forceNumber: boolean) => {
    const mark = marks?.get(n.id);
    return (
      <button
        type="button"
        key={n.id}
        className={`move ${n.id === current ? 'current' : ''} ${mark ? 'flagged' : ''}`}
        title={mark}
        onClick={() => onSelect(n.id)}
        data-node={n.id}
      >
        {moveLabel(n, forceNumber)}
        {mark && <span aria-hidden> ⚑</span>}
      </button>
    );
  };

  const line = (startId: string, forceFirstNumber: boolean): ReactNode[] => {
    const out: ReactNode[] = [];
    let parent = tree.nodes[startId];
    let force = forceFirstNumber;
    while (parent.children.length) {
      const main = tree.nodes[parent.children[0]];
      out.push(move(main, force));
      force = false;
      for (const vid of parent.children.slice(1)) {
        const v = tree.nodes[vid];
        out.push(
          <span className="variation" key={`v-${vid}`}>
            ({move(v, true)}
            {line(vid, false)})
          </span>,
        );
        force = true;
      }
      parent = main;
    }
    return out;
  };

  const moves = line(tree.root, true);
  return (
    <div className="move-tree" aria-label="Moves">
      {moves.length ? moves : <span className="muted">Play a move on the board, or paste a PGN.</span>}
    </div>
  );
}
