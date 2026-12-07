// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import type { ItemSummary, Stage } from '@radar/shared';
import { FAMILY_ORDER, LIFECYCLE } from './facets';
import type { QuarterMilestone } from './quarter';

/**
 * Compare quarters (design/screens/Compare.dc.html, DESIGN.md §3): the milestones of two quarters
 * side by side. Our data adds "rolling out" to the design's four milestone types.
 */
export const COMPARE_STAGES: Stage[] = ['private-preview', 'public-preview', 'rolling-out', 'ga', 'retiring'];

export const TILE_LABEL: Partial<Record<Stage, string>> = {
  'private-preview': 'New private previews',
  'public-preview': 'New public previews',
  'rolling-out': 'Started rolling out',
  ga: 'Reached GA',
  retiring: 'Retirements',
};

/** "+2", "−3" (a real minus sign) or "±0". */
export const signed = (d: number) => (d > 0 ? `+${d}` : d < 0 ? `−${-d}` : '±0');

const rank = (s: Stage) => LIFECYCLE.findIndex((l) => l.id === s);

export interface Journey {
  item: ItemSummary;
  from: QuarterMilestone;
  to: QuarterMilestone;
}

export interface Comparison {
  tiles: { stage: Stage; a: number; b: number }[];
  /** Features with a milestone in both quarters. */
  both: Set<string>;
  /** Those of them that reached a later stage in the later quarter. */
  journeys: Journey[];
  families: { family: string; a: number; b: number }[];
}

/** The furthest stage a feature reached within one quarter's milestones. */
function furthest(list: QuarterMilestone[]): Map<string, QuarterMilestone> {
  const out = new Map<string, QuarterMilestone>();
  for (const m of list) {
    const cur = out.get(m.item.id);
    if (!cur || rank(m.stage) > rank(cur.stage)) out.set(m.item.id, m);
  }
  return out;
}

/**
 * `a` and `b` are each quarter's milestones after filtering; `aFirst` says whether quarter A comes
 * before B, so "moved forward" always reads from the earlier quarter to the later one.
 */
export function compareQuarters(a: QuarterMilestone[], b: QuarterMilestone[], aFirst = true): Comparison {
  const tiles = COMPARE_STAGES.map((stage) => ({
    stage,
    a: a.filter((m) => m.stage === stage).length,
    b: b.filter((m) => m.stage === stage).length,
  }));

  const inA = furthest(a);
  const inB = furthest(b);
  const both = new Set([...inA.keys()].filter((id) => inB.has(id)));
  const [early, late] = aFirst ? [inA, inB] : [inB, inA];
  const journeys: Journey[] = [];
  for (const id of both) {
    const from = early.get(id)!;
    const to = late.get(id)!;
    if (rank(to.stage) > rank(from.stage)) journeys.push({ item: to.item, from, to });
  }
  journeys.sort(
    (x, y) => x.to.date.value.localeCompare(y.to.date.value) || x.item.title.localeCompare(y.item.title),
  );

  const fam = new Map<string, { a: number; b: number }>();
  const add = (list: QuarterMilestone[], key: 'a' | 'b') => {
    for (const m of list) {
      const f = fam.get(m.item.productFamily) ?? { a: 0, b: 0 };
      f[key]++;
      fam.set(m.item.productFamily, f);
    }
  };
  add(a, 'a');
  add(b, 'b');
  const order = (f: string) => {
    const i = (FAMILY_ORDER as readonly string[]).indexOf(f);
    return i === -1 ? FAMILY_ORDER.length : i;
  };
  const families = [...fam.entries()]
    .sort(([x], [y]) => order(x) - order(y) || x.localeCompare(y))
    .map(([family, n]) => ({ family, ...n }));

  return { tiles, both, journeys, families };
}

/** One quarter's milestones grouped by type, in the tiles' order, each group by date. */
export function byStage(list: QuarterMilestone[]): { stage: Stage; items: QuarterMilestone[] }[] {
  return COMPARE_STAGES.map((stage) => ({
    stage,
    items: list
      .filter((m) => m.stage === stage)
      .sort((x, y) => x.date.value.localeCompare(y.date.value) || x.item.title.localeCompare(y.item.title)),
  })).filter((g) => g.items.length > 0);
}
