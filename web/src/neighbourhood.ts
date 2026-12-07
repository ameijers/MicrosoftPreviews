// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import type { ItemSummary, RelationsGraph } from '@radar/shared';
import { neighboursIn } from './meaning';

/**
 * The flat neighbourhood of one feature: the feature in the middle, the features most like it around
 * it (closer when more alike), and a few of theirs on an outer ring. Positions are in a 1200 × 680 box,
 * with room at the sides for labels.
 */
export const BOX = { w: 1200, h: 680 };
const CX = BOX.w / 2;
const CY = BOX.h / 2;
/** Similarity a link needs to be drawn. */
export const LINK_MIN = 0.6;
const FIRST = 8;
const SECOND_EACH = 2;
const SECOND_MAX = 12;
/** Wider than tall, to use the screen. */
const STRETCH = 1.45;
/** Neighbours linked to each other only when this alike, or the inner ring becomes a web. */
const SIDE_MIN = 0.7;

export interface NNode {
  id: string;
  item: ItemSummary;
  ring: 0 | 1 | 2;
  x: number;
  y: number;
  /** Similarity to the focus (ring 1) or to its parent (ring 2). */
  score?: number;
  /** Ring 2: the ring 1 node it hangs from. */
  parent?: string;
}

export interface NLink {
  a: string;
  b: string;
  score: number;
}

export interface Neighbourhood {
  nodes: NNode[];
  links: NLink[];
}

/** Distance from the centre for a ring 1 node: 120 at 100% alike, out to 230 at the cut-off. */
const ringOneRadius = (score: number) => 120 + ((1 - score) / (1 - LINK_MIN)) * 110;

export function neighbourhoodOf(
  graph: RelationsGraph,
  at: Map<string, number>,
  focus: ItemSummary,
  /** Features that may be shown (those passing the filters). */
  byId: Map<string, ItemSummary>,
): Neighbourhood {
  const near = (id: string) =>
    neighboursIn(graph, at, id).filter(([o, s]) => s >= LINK_MIN && o !== id && byId.has(o));
  const nodes: NNode[] = [{ id: focus.id, item: focus, ring: 0, x: CX, y: CY }];
  const links: NLink[] = [];
  const placed = new Set([focus.id]);

  const first = near(focus.id).slice(0, FIRST);
  const step = (Math.PI * 2) / Math.max(first.length, 1);
  first.forEach(([id, score], k) => {
    const a = -Math.PI / 2 + k * step;
    const r = ringOneRadius(score);
    nodes.push({
      id,
      item: byId.get(id)!,
      ring: 1,
      score,
      x: CX + Math.cos(a) * r * STRETCH,
      y: CY + Math.sin(a) * r,
    });
    placed.add(id);
    links.push({ a: focus.id, b: id, score });
  });

  // Ring 1 nodes that are also alike each other: shows which neighbours form a group.
  for (let i = 0; i < first.length; i++)
    for (const [o, s] of near(first[i]![0]))
      if (s >= SIDE_MIN && first.some(([f], j) => f === o && j > i))
        links.push({ a: first[i]![0], b: o, score: s });

  // The outer ring: each neighbour's own closest, fanned out around it.
  let second = 0;
  first.forEach(([pid], k) => {
    const a = -Math.PI / 2 + k * step;
    const kids = near(pid)
      .filter(([o]) => !placed.has(o))
      .slice(0, SECOND_EACH);
    kids.forEach(([id, score], j) => {
      if (second >= SECOND_MAX) return;
      second++;
      placed.add(id);
      const spread = Math.min(step / 2.4, 0.32);
      const ak = a + (kids.length === 1 ? 0 : (j - (kids.length - 1) / 2) * spread);
      const r = 290;
      nodes.push({
        id,
        item: byId.get(id)!,
        ring: 2,
        score,
        parent: pid,
        x: CX + Math.cos(ak) * r * 1.3,
        y: CY + Math.sin(ak) * r * 1.02,
      });
      links.push({ a: pid, b: id, score });
    });
  });
  return { nodes, links };
}

/**
 * Splits a label into at most `lines` lines of at most `width` characters, breaking between words.
 * Whatever still doesn't fit ends the last line with an ellipsis (the full name is in the tooltip).
 */
export function wrapLabel(text: string, width: number, lines = 2): string[] {
  const out: string[] = [];
  let rest = text.trim();
  while (rest.length > width && out.length < lines - 1) {
    const cut = rest.lastIndexOf(' ', width);
    const at = cut > 0 ? cut : width;
    out.push(rest.slice(0, at).trimEnd());
    rest = rest.slice(at).trimStart();
  }
  if (rest.length > width) {
    const cut = rest.lastIndexOf(' ', width - 1);
    rest = `${rest.slice(0, cut > width / 2 ? cut : width - 1).trimEnd()}…`;
  }
  if (rest) out.push(rest);
  return out;
}

const lower = (s: string) => s.toLowerCase().replace(/^(microsoft|azure)\s+/, '');

/**
 * A name without the "Product name:" it starts with, when that only repeats its product or family
 * ("Microsoft Purview compliance portal: eDiscovery hold reports" → "eDiscovery hold reports").
 */
export function shortName(item: Pick<ItemSummary, 'title' | 'products' | 'productFamily'>): string {
  const m = /^([^:]{3,60}):\s+(.{8,})$/.exec(item.title);
  if (!m) return item.title;
  const head = lower(m[1]!);
  const names = [...item.products, item.productFamily].map(lower).filter((n) => n.length >= 3);
  return names.some((n) => head.startsWith(n) || n.startsWith(head)) ? m[2]! : item.title;
}
