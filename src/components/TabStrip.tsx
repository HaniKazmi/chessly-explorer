import { useEffect, useRef } from 'react';
import type { Namer } from '../lib/analyses';
import type { Tabs } from '../lib/tabs';

interface Props {
  tabs: Tabs;
  namer: Namer;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onNew: () => void;
}

export function TabStrip({ tabs, namer, onSelect, onClose, onNew }: Props) {
  const strip = useRef<HTMLDivElement>(null);

  // Keep the tab in front in view when the strip scrolls sideways (phones, or many tabs).
  useEffect(() => {
    strip.current?.querySelector<HTMLElement>('.tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [tabs.active, tabs.order.length]);

  return (
    <div className="tab-strip">
      <div ref={strip} className="tabs" role="tablist" aria-label="Open analyses">
        {tabs.order.map(id => {
          const a = tabs.byId[id];
          const { name, detail } = namer(a);
          const active = id === tabs.active;
          return (
            <div key={id} className={`tab ${active ? 'active' : ''}`}>
              <button
                type="button"
                role="tab"
                className="tab-name"
                aria-selected={active}
                title={detail ?? name}
                onClick={() => onSelect(id)}
                // Middle-click closes, as in a browser.
                onAuxClick={e => e.button === 1 && onClose(id)}
              >
                {name}
              </button>
              <button type="button" className="tab-close" aria-label={`Close ${name}`} title="Close tab (kept under Analyses)" onClick={() => onClose(id)}>
                ×
              </button>
            </div>
          );
        })}
      </div>
      <button type="button" className="tab-new" aria-label="New analysis" title="New analysis" onClick={onNew}>
        +
      </button>
    </div>
  );
}
