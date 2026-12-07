// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import type { ItemSummary, ResourceIndex } from '@radar/shared';
import type { FacetCounts } from './components/FilterRail';
import { cloudValues, familyValues, passes, relTypeOf, type Skip } from './facets';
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
  const prod: Record<string, Map<string, number>> = {};
  for (const item of allItems) {
    const [family, ...products] = familyValues(item);
    const m = (prod[family!] ??= new Map());
    for (const p of products) if (!m.has(p)) m.set(p, 0);
  }
  for (const r of rows) {
    if (r.passes('st')) st[r.stage] = (st[r.stage] ?? 0) + 1;
    if (r.passes('cl')) for (const c of cloudValues(r.item)) cl[c] = (cl[c] ?? 0) + 1;
    if (r.passes('fam')) {
      const [family, ...products] = familyValues(r.item);
      fam[family!] = (fam[family!] ?? 0) + 1;
      const m = (prod[family!] ??= new Map());
      for (const p of products) m.set(p, (m.get(p) ?? 0) + 1);
    }
  }
  // Keep selected products listed even when the other filters leave none of them.
  for (const key of Object.keys(state.fam)) {
    const i = key.indexOf('::');
    if (i > 0) (prod[key.slice(0, i)] ??= new Map()).set(key, prod[key.slice(0, i)]?.get(key) ?? 0);
  }
  const products: FacetCounts['products'] = {};
  for (const [f, m] of Object.entries(prod))
    products[f] = [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  const rel: Record<string, number> = {};
  for (const item of visibleItems)
    for (const [kind, domain, ms] of index?.items[item.id] ?? []) {
      if ((state.ms && !ms) || state.hide.includes(domain)) continue;
      const t = relTypeOf(kind);
      rel[t] = (rel[t] ?? 0) + 1;
    }
  return { st, fam, cl, products, rel };
}

/** Related links indexed for one feature that the content filters let through. */
export function relatedCount(id: string, index: ResourceIndex | undefined, state: ViewState): number {
  let n = 0;
  for (const [kind, domain, ms] of index?.items[id] ?? [])
    if (!(state.ms && !ms) && !state.hide.includes(domain) && passes(state.rel, relTypeOf(kind))) n++;
  return n;
}
