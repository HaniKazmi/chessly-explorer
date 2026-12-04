import { getAnalyses, isBlank, loadTabList, migrateWorking, newAnalysis, type StoredAnalysis } from './analyses';

/** The open analyses: their order in the tab strip, which is in front, and their contents. */
export interface Tabs {
  order: string[];
  active: string;
  byId: Record<string, StoredAnalysis>;
}

export const activeTab = (t: Tabs) => t.byId[t.active];

export function tabsOf(list: StoredAnalysis[], active?: string): Tabs {
  const byId = Object.fromEntries(list.map(a => [a.id, a]));
  const order = list.map(a => a.id);
  return { order, byId, active: active && byId[active] ? active : order[0] };
}

/**
 * Brings `a` to the front: its tab if it is already open; otherwise a new tab
 * after the current one, or in the current one's place when that holds
 * nothing worth keeping. `dropped` names a blank tab it replaced, which the
 * caller forgets.
 */
export function openTab(t: Tabs, a: StoredAnalysis): { tabs: Tabs; dropped?: string } {
  if (t.byId[a.id]) return { tabs: { ...t, active: a.id } };
  const cur = activeTab(t);
  if (cur && isBlank(cur)) {
    const { [cur.id]: _, ...rest } = t.byId;
    return { tabs: { order: t.order.map(id => (id === cur.id ? a.id : id)), active: a.id, byId: { ...rest, [a.id]: a } }, dropped: cur.id };
  }
  const at = t.order.indexOf(t.active);
  return { tabs: { order: [...t.order.slice(0, at + 1), a.id, ...t.order.slice(at + 1)], active: a.id, byId: { ...t.byId, [a.id]: a } } };
}

/**
 * Closes a tab. The analysis stays on the device unless it is blank, in which
 * case `dropped` names it for the caller to forget. The tab to its right comes
 * to the front (or the one to its left at the end); closing the last tab
 * leaves a fresh one, so there is always a board.
 */
export function closeTab(t: Tabs, id: string, fresh: () => StoredAnalysis): { tabs: Tabs; dropped?: string } {
  const a = t.byId[id];
  if (!a) return { tabs: t };
  const at = t.order.indexOf(id);
  const order = t.order.filter(x => x !== id);
  const { [id]: _, ...byId } = t.byId;
  const dropped = isBlank(a) ? id : undefined;
  if (!order.length) {
    const f = fresh();
    return { tabs: { order: [f.id], active: f.id, byId: { [f.id]: f } }, dropped };
  }
  const active = t.active === id ? order[Math.min(at, order.length - 1)] : t.active;
  return { tabs: { order, active, byId }, dropped };
}

/** Applies `fn` to the tab in front. */
export function updateActive(t: Tabs, fn: (a: StoredAnalysis) => StoredAnalysis): Tabs {
  const a = activeTab(t);
  return a ? { ...t, byId: { ...t.byId, [a.id]: fn(a) } } : t;
}

/**
 * The tabs open at the last visit. Tabs whose analysis has gone (deleted
 * elsewhere, or storage cleared) are skipped; with none left there is one
 * fresh tab.
 */
export async function restoreTabs(): Promise<Tabs> {
  try {
    const list = loadTabList();
    if (list) {
      const found = (await getAnalyses(list.order)).filter((a): a is StoredAnalysis => !!a);
      if (found.length) return tabsOf(found, list.active);
    } else {
      const migrated = await migrateWorking();
      if (migrated) return tabsOf([migrated]);
    }
  } catch {
    // Storage unavailable: start afresh rather than not at all.
  }
  return tabsOf([newAnalysis()]);
}
