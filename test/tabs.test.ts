import { describe, expect, it } from 'vitest';
import { parseSan } from 'chessops/san';
import type { NormalMove } from 'chessops/types';
import { fromStored, isBlank, newAnalysis, type StoredAnalysis } from '../src/lib/analyses';
import { positionFromFen } from '../src/lib/chess';
import { closeTab, openTab, tabsOf, updateActive } from '../src/lib/tabs';
import { addMove } from '../src/lib/tree';

/** An analysis with `san` played from the start, so it isn't blank. */
function withMove(san = 'e4'): StoredAnalysis {
  const a = newAnalysis();
  const pos = positionFromFen(a.tree.nodes[a.tree.root].fen)!;
  const r = addMove(a.tree, a.tree.root, pos, parseSan(pos, san) as NormalMove);
  return { ...a, tree: r.tree, current: r.id };
}

describe('openTab', () => {
  it('opens a new tab after the one in front', () => {
    const [a, b, c] = [withMove(), withMove(), withMove()];
    const { tabs, dropped } = openTab(tabsOf([a, b], a.id), c);
    expect(tabs.order).toEqual([a.id, c.id, b.id]);
    expect(tabs.active).toBe(c.id);
    expect(dropped).toBeUndefined();
  });

  it('switches to an analysis that is already open, keeping its current state', () => {
    const [a, b] = [withMove(), withMove()];
    const t = tabsOf([a, b], b.id);
    const { tabs } = openTab(t, { ...a, current: a.tree.root });
    expect(tabs.order).toEqual([a.id, b.id]);
    expect(tabs.active).toBe(a.id);
    expect(tabs.byId[a.id]).toBe(a);
  });

  it('replaces a blank tab in front rather than piling up empty ones', () => {
    const [a, blank, c] = [withMove(), newAnalysis(), withMove()];
    const { tabs, dropped } = openTab(tabsOf([a, blank], blank.id), c);
    expect(tabs.order).toEqual([a.id, c.id]);
    expect(tabs.byId[blank.id]).toBeUndefined();
    expect(dropped).toBe(blank.id);
  });

  it('keeps a named tab even with no moves', () => {
    const named = { ...newAnalysis(), name: 'To study' };
    expect(isBlank(named)).toBe(false);
    const c = withMove();
    expect(openTab(tabsOf([named]), c).tabs.order).toEqual([named.id, c.id]);
  });
});

describe('closeTab', () => {
  it('brings the tab to the right forward, or the left one at the end', () => {
    const [a, b, c] = [withMove(), withMove(), withMove()];
    expect(closeTab(tabsOf([a, b, c], b.id), b.id, newAnalysis).tabs.active).toBe(c.id);
    expect(closeTab(tabsOf([a, b, c], c.id), c.id, newAnalysis).tabs.active).toBe(b.id);
    // Closing one behind leaves the front one in front.
    const { tabs, dropped } = closeTab(tabsOf([a, b, c], a.id), c.id, newAnalysis);
    expect(tabs).toMatchObject({ order: [a.id, b.id], active: a.id });
    expect(dropped).toBeUndefined();
  });

  it('forgets a blank analysis, and leaves a fresh tab after the last', () => {
    const blank = newAnalysis();
    const fresh = newAnalysis();
    const { tabs, dropped } = closeTab(tabsOf([blank]), blank.id, () => fresh);
    expect(dropped).toBe(blank.id);
    expect(tabs).toEqual({ order: [fresh.id], active: fresh.id, byId: { [fresh.id]: fresh } });
  });
});

describe('tabs', () => {
  it('changes only the tab in front', () => {
    const [a, b] = [withMove(), withMove()];
    const t = updateActive(tabsOf([a, b], b.id), x => ({ ...x, name: 'Renamed' }));
    expect(t.byId[b.id].name).toBe('Renamed');
    expect(t.byId[a.id]).toBe(a);
  });

  it('falls back to the first tab when the remembered one is gone', () => {
    const [a, b] = [withMove(), withMove()];
    expect(tabsOf([a, b], 'gone').active).toBe(a.id);
  });

  it('reads analyses saved before tabs', () => {
    const { updatedAt: _, ...old } = withMove();
    const a = fromStored({ ...old, name: 'Italian prep', savedAt: '2026-01-02T03:04:05.000Z' });
    expect(a).toMatchObject({ id: old.id, name: 'Italian prep', updatedAt: '2026-01-02T03:04:05.000Z' });
    expect(fromStored({ ...old, id: undefined })).toBeUndefined();
    expect(fromStored({ ...old, name: '  ' })?.name).toBeUndefined();
  });
});
