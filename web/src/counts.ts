// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import type { ItemSummary, ResourceIndex } from '@radar/shared';
import type { FacetCounts } from './components/FilterRail';
import { cloudValues, famDepth, familyValues, parentKey, passes, relTypeOf, type Skip } from './facets';
import type { ViewState } from './state';

/**
 * Facet counts: each group counted with every other group's filters applied, not its own. Every
 * product in `allItems` is listed, with 0 when the filters leave none, so the rail never loses one.
 */
export function countFacets(
  rows: { item: ItemSummary; stage: string; passes: (skip?: Skip) => boolean }[],
  visibleItems: ItemSummary[],
  index: ResourceIndex | undefined,
  state: ViewState,
  allItems: ItemSummary[],
): FacetCounts {
  const st: Record<string, number> = {};
  const fam: Record<string, number> = {};
  const cl: Record<string, number> = {};
  // Products per family, and areas per product: every one known, so none drops out of the rail.
  const prod: Record<string, Map<string, number>> = {};
  const area: Record<string, Map<string, number>> = {};
  const bucket = (key: string) =>
    famDepth(key) === 1 ? (prod[parentKey(key)] ??= new Map()) : (area[parentKey(key)] ??= new Map());
  for (const item of allItems) {
    const [, ...keys] = familyValues(item);
    for (const k of keys) {
      const m = bucket(k);
      if (!m.has(k)) m.set(k, 0);
    }
  }
  for (const r of rows) {
    if (r.passes('st')) st[r.stage] = (st[r.stage] ?? 0) + 1;
    if (r.passes('cl')) for (const c of cloudValues(r.item)) cl[c] = (cl[c] ?? 0) + 1;
    if (r.passes('fam')) {
      const [family, ...keys] = familyValues(r.item);
      fam[family!] = (fam[family!] ?? 0) + 1;
      for (const k of keys) {
        const m = bucket(k);
        m.set(k, (m.get(k) ?? 0) + 1);
      }
    }
  }
  // Keep selected products listed even when the other filters leave none of them.
  for (const key of Object.keys(state.fam))
    if (famDepth(key) > 0) {
      const m = bucket(key);
      m.set(key, m.get(key) ?? 0);
    }
  const sorted = (maps: Record<string, Map<string, number>>) =>
    Object.fromEntries(
      Object.entries(maps).map(([k, m]) => [
        k,
        [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
      ]),
    );
  const products: FacetCounts['products'] = sorted(prod);
  const areas: FacetCounts['areas'] = sorted(area);

  const rel: Record<string, number> = {};
  for (const item of visibleItems)
    for (const [kind, domain, ms] of index?.items[item.id] ?? []) {
      if ((state.ms && !ms) || state.hide.includes(domain)) continue;
      const t = relTypeOf(kind);
      rel[t] = (rel[t] ?? 0) + 1;
    }
  return { st, fam, cl, products, areas, rel };
}

/** Related links indexed for one feature that the content filters let through. */
export function relatedCount(id: string, index: ResourceIndex | undefined, state: ViewState): number {
  let n = 0;
  for (const [kind, domain, ms] of index?.items[id] ?? [])
    if (!(state.ms && !ms) && !state.hide.includes(domain) && passes(state.rel, relTypeOf(kind))) n++;
  return n;
}
