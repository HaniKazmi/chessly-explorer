import { useEffect, useRef, type ReactNode } from 'react';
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

  // On phones the list is a short scrolling box, so keep the current move in
  // view. Only the box scrolls: scrollIntoView would move the page too and
  // pull the board out of sight.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    const cur = el?.querySelector<HTMLElement>('.move.current');
    if (!el || !cur || el.scrollHeight <= el.clientHeight) return;
    // .move-tree is position: relative, so offsetTop is measured from the box.
    const top = cur.offsetTop;
    if (top < el.scrollTop) el.scrollTop = top - 4;
    else if (top + cur.offsetHeight > el.scrollTop + el.clientHeight) el.scrollTop = top + cur.offsetHeight - el.clientHeight + 4;
  }, [current, tree]);

  const moves = line(tree.root, true);
  return (
    <div className="move-tree" aria-label="Moves" ref={box}>
      {moves.length ? moves : <span className="muted">Play a move on the board, or paste a PGN.</span>}
    </div>
  );
}
