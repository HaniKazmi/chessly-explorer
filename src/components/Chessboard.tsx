import { useEffect, useRef } from 'react';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Config } from 'chessground/config';
import type { DrawBrushes } from 'chessground/draw';

/** Board brushes; keys must be unique because chessground uses them as SVG marker ids. */
export const BRUSHES: DrawBrushes = {
  green: { key: 'g', color: '#15781B', opacity: 1, lineWidth: 10 },
  red: { key: 'r', color: '#882020', opacity: 1, lineWidth: 10 },
  blue: { key: 'b', color: '#003088', opacity: 1, lineWidth: 10 },
  yellow: { key: 'y', color: '#e68f00', opacity: 1, lineWidth: 10 },
  mine: { key: 'cxm', color: '#15781B', opacity: 0.85, lineWidth: 11 },
  theirs: { key: 'cxt', color: '#1d4ed8', opacity: 0.7, lineWidth: 11 },
  opportunity: { key: 'cxo', color: '#e68f00', opacity: 0.9, lineWidth: 7 },
  threat: { key: 'cxr', color: '#c62828', opacity: 0.9, lineWidth: 7 },
  engine: { key: 'cxe', color: '#5b4b8a', opacity: 0.75, lineWidth: 10 },
};

interface Props {
  /** Should be memoized: every new object is pushed to chessground. */
  config: Config;
  onApi?: (api: Api | undefined) => void;
  className?: string;
}

export function Chessboard({ config, onApi, className }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const api = useRef<Api>(undefined);

  useEffect(() => {
    const cg = Chessground(el.current!, { ...config, drawable: { brushes: BRUSHES, ...config.drawable } });
    api.current = cg;
    onApi?.(cg);
    return () => {
      cg.destroy();
      api.current = undefined;
      onApi?.(undefined);
    };
    // Created once; later config changes go through set() below, which keeps
    // in-progress drags and animations intact.
  }, []);

  useEffect(() => {
    api.current?.set(config);
  }, [config]);

  return <div ref={el} className={`board ${className ?? ''}`} />;
}
