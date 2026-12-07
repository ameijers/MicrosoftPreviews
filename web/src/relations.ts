import type { ItemSummary, RelationsGraph, ResourceIndex, ResourceLink, Stage } from '@radar/shared';
import { FAMILY_ORDER } from './facets';

/**
 * Relations 3D (design/screens/Relations.dc.html, DESIGN.md §3). Our features play the design's
 * "products": families orbit the centre, features cluster around their family (placed by meaning
 * within it, from the embedding map), and the focused feature's related links sit beside it.
 * "Works with" becomes "similar": the data knows which features read alike, not which integrate.
 */
export type V3 = [number, number, number];
export type NodeKind = 'family' | 'feature' | 'content';
export type EdgeKind = 'belongs' | 'similar' | 'documents';

export interface RNode {
  id: string;
  kind: NodeKind;
  label: string;
  family: string;
  pos: V3;
  item?: ItemSummary;
  link?: ResourceLink;
  /** For content: the feature it documents. */
  parent?: string;
}

export interface REdge {
  a: number;
  b: number;
  kind: EdgeKind;
  /** Similarity, 0–1, for "similar" edges. */
  score?: number;
}

export interface RGraph {
  nodes: RNode[];
  edges: REdge[];
  index: Map<string, number>;
  adj: { to: number; kind: EdgeKind; score?: number }[][];
  /** Features that pass the filters, and how many of them are drawn. */
  total: number;
  shown: number;
}

/** Most features drawn at once (the design asks for smooth at about 1,000 nodes). */
export const MAX_FEATURES = 1000;
/** `max` for every feature that passes the filters. */
export const ALL_FEATURES = 0;
/** Similar edges between drawn features, and the extra neighbours pinned around the focus. */
const SIMILAR_MIN = 0.7;
const SIMILAR_PER_FEATURE = 4;
const FOCUS_MIN = 0.65;
const FOCUS_NEIGHBOURS = 8;

const ORBIT = 650;
export const familyId = (f: string) => `fam:${f}`;
export const contentId = (url: string) => `doc:${url}`;

const DAY = 86_400_000;
function nearestDays(item: ItemSummary, now: number): number {
  let best = Infinity;
  for (const d of Object.values(item.dates))
    if (d) best = Math.min(best, Math.abs(Date.parse(`${d.value}T00:00:00Z`) - now) / DAY);
  return best;
}

/** A repeatable pseudo-random number per string, 0–1. */
function hash01(s: string, salt = 0): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 100000) / 100000;
}

function dirOf(s: string): V3 {
  const u = hash01(s, 1) * 2 - 1;
  const th = hash01(s, 2) * Math.PI * 2;
  const r = Math.sqrt(1 - u * u);
  return [r * Math.cos(th), u * 0.75, r * Math.sin(th)];
}

const clampLen = (v: V3, max: number): V3 => {
  const l = Math.hypot(...v);
  return l <= max ? v : (v.map((x) => (x / l) * max) as V3);
};

const familyRank = (f: string) => {
  const i = (FAMILY_ORDER as readonly string[]).indexOf(f);
  return i === -1 ? FAMILY_ORDER.length : i;
};

/** Neighbours from the embedding map, best first, as [item id, similarity]. */
function neighboursOf(graph: RelationsGraph | undefined, at: Map<string, number>, id: string) {
  const i = at.get(id);
  const flat = i === undefined ? undefined : graph?.neighbors[i];
  const out: [string, number][] = [];
  if (!flat || !graph) return out;
  for (let k = 0; k + 1 < flat.length; k += 2) {
    const other = graph.ids[flat[k]!];
    if (other) out.push([other, flat[k + 1]! / 1000]);
  }
  return out;
}

export interface GraphInput {
  /** Features that pass the filters. */
  items: ItemSummary[];
  graph?: RelationsGraph;
  index?: ResourceIndex;
  today: string;
  /** Always drawn, with its closest neighbours. */
  focus?: string;
  /** The related links drawn as content nodes beside their feature. */
  content?: { feature: string; links: ResourceLink[] };
  max?: number;
  /**
   * Spreads each family's features out (by this factor) more than it moves the families apart (by its
   * square root): the map still fits the screen, and the clusters are looser. 1 is compact, up to 3.
   */
  spacing?: number;
}

export function buildGraph({
  items,
  graph,
  index,
  today,
  focus,
  content,
  max = MAX_FEATURES,
  spacing = 1,
}: GraphInput): RGraph {
  const now = Date.parse(`${today}T00:00:00Z`);
  const at = new Map(graph?.ids.map((id, i) => [id, i]) ?? []);
  const byId = new Map(items.map((i) => [i.id, i]));

  // Which features: those with related content first, then those with a milestone closest to today.
  const ranked = [...items].sort(
    (a, b) =>
      Number((index?.items[b.id]?.length ?? 0) > 0) - Number((index?.items[a.id]?.length ?? 0) > 0) ||
      nearestDays(a, now) - nearestDays(b, now) ||
      a.id.localeCompare(b.id),
  );
  const top = max > 0 ? ranked.slice(0, max) : ranked;
  const chosen = new Set(top.map((i) => i.id));
  if (focus && byId.has(focus)) {
    chosen.add(focus);
    neighboursOf(graph, at, focus)
      .filter(([id, s]) => s >= FOCUS_MIN && byId.has(id))
      .slice(0, FOCUS_NEIGHBOURS)
      .forEach(([id]) => chosen.add(id));
  }
  const features = [...chosen].map((id) => byId.get(id)!);

  const nodes: RNode[] = [];
  const edges: REdge[] = [];
  const indexOf = new Map<string, number>();
  const add = (n: RNode) => {
    indexOf.set(n.id, nodes.length);
    nodes.push(n);
    return nodes.length - 1;
  };

  // Families on an orbit, alternately a little above and below.
  // From every filtered feature, so pinning the focus never moves the layout.
  const apart = Math.sqrt(spacing);
  const families = [...new Set(items.map((f) => f.productFamily))].sort(
    (a, b) => familyRank(a) - familyRank(b) || a.localeCompare(b),
  );
  families.forEach((f, i) => {
    const a = (i / families.length) * Math.PI * 2;
    add({
      id: familyId(f),
      kind: 'family',
      label: f,
      family: f,
      pos: [Math.cos(a) * ORBIT * apart, (i % 2 ? 1 : -1) * 80 * apart, Math.sin(a) * ORBIT * apart],
    });
  });

  // Features around their family, laid out by meaning (the embedding map) within it.
  for (const f of families) {
    const centre = nodes[indexOf.get(familyId(f))!]!.pos;
    const members = features.filter((i) => i.productFamily === f).sort((a, b) => a.id.localeCompare(b.id));
    // Size and centre come from the family as a whole, not from what happens to be drawn.
    const radius =
      spacing * Math.max(90, 42 * Math.cbrt(Math.max(1, top.filter((i) => i.productFamily === f).length)));
    const posOf = (id: string) => {
      const k = at.get(id);
      return k === undefined || !graph
        ? undefined
        : ([graph.positions[k * 3]!, graph.positions[k * 3 + 1]!, graph.positions[k * 3 + 2]!] as V3);
    };
    const raw = members.map((m) => posOf(m.id));
    const known = items
      .filter((i) => i.productFamily === f)
      .map((i) => posOf(i.id))
      .filter((p): p is V3 => p !== undefined);
    const mean: V3 = [0, 1, 2].map((d) => known.reduce((s, p) => s + p[d]!, 0) / (known.length || 1)) as V3;
    // The 90th percentile, so a few outliers don't squeeze the rest into a ball.
    const dists = known
      .map((p) => Math.hypot(p[0] - mean[0], p[1] - mean[1], p[2] - mean[2]))
      .sort((a, b) => a - b);
    const spread = Math.max(1e-6, dists[Math.floor(dists.length * 0.9)] ?? 1);
    members.forEach((m, i) => {
      const p = raw[i];
      const off: V3 = p
        ? clampLen([0, 1, 2].map((d) => ((p[d]! - mean[d]!) / spread) * radius) as V3, radius * 1.3)
        : (dirOf(m.id).map((v) => v * radius * Math.cbrt(hash01(m.id, 3))) as V3);
      const n = add({
        id: m.id,
        kind: 'feature',
        label: m.title,
        family: f,
        item: m,
        pos: [centre[0] * 1.12 + off[0], centre[1] + off[1], centre[2] * 1.12 + off[2]],
      });
      edges.push({ a: indexOf.get(familyId(f))!, b: n, kind: 'belongs' });
    });
  }

  // Similar features, among those drawn.
  const seen = new Set<string>();
  for (const f of features) {
    const isFocus = f.id === focus;
    let n = 0;
    for (const [other, score] of neighboursOf(graph, at, f.id)) {
      if (n >= (isFocus ? FOCUS_NEIGHBOURS : SIMILAR_PER_FEATURE)) break;
      if (score < (isFocus ? FOCUS_MIN : SIMILAR_MIN)) break;
      const j = indexOf.get(other);
      if (j === undefined || other === f.id) continue;
      n++;
      const key = f.id < other ? `${f.id}|${other}` : `${other}|${f.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({ a: indexOf.get(f.id)!, b: j, kind: 'similar', score });
    }
  }

  // The focused feature's related links, beside it.
  const owner = content && indexOf.get(content.feature);
  if (content && owner !== undefined) {
    const base = nodes[owner]!.pos;
    for (const link of content.links) {
      const id = contentId(link.url);
      if (indexOf.has(id)) continue;
      const d = dirOf(link.url);
      const r = 26 + 14 * hash01(link.url, 4);
      const c = add({
        id,
        kind: 'content',
        label: link.title,
        family: nodes[owner]!.family,
        link,
        parent: content.feature,
        pos: [base[0] + d[0] * r, base[1] + d[1] * r, base[2] + d[2] * r],
      });
      edges.push({ a: owner, b: c, kind: 'documents' });
    }
  }

  const adj: RGraph['adj'] = nodes.map(() => []);
  for (const e of edges) {
    adj[e.a]!.push({ to: e.b, kind: e.kind, ...(e.score ? { score: e.score } : {}) });
    adj[e.b]!.push({ to: e.a, kind: e.kind, ...(e.score ? { score: e.score } : {}) });
  }
  return { nodes, edges, index: indexOf, adj, total: items.length, shown: features.length };
}

/** Steps from the focus to every node within `hops` (the neighbourhood control). */
/**
 * Nodes within `hops` links of `start`, with their distance. A `hub` (a family, linked to every one of
 * its features) is reached but not walked through, unless the walk starts there: otherwise two hops
 * from any feature would be its whole family.
 */
export function hopsFrom(
  adj: RGraph['adj'],
  start: number,
  hops: number,
  hub: (i: number) => boolean = () => false,
): Map<number, number> {
  const out = new Map([[start, 0]]);
  let frontier = [start];
  for (let d = 1; d <= hops && frontier.length; d++) {
    const next: number[] = [];
    for (const i of frontier) {
      if (i !== start && hub(i)) continue;
      for (const { to } of adj[i]!)
        if (!out.has(to)) {
          out.set(to, d);
          next.push(to);
        }
    }
    frontier = next;
  }
  return out;
}

// Words that say nothing about what a feature is about.
const STOP = new Set(
  (
    'a an and are as at be by for from in into is it its of on or the to with without new now support ' +
    'supports supported available availability general generally preview public private release released ' +
    'update updates updated feature features ga using use via your you can will more microsoft based ' +
    'enhanced improved improvements capability capabilities option options ability allow allows end ends ending ' +
    'starting begins coming soon'
  ).split(' '),
);
const wordsOf = (text: string) =>
  new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9+#.]+/)
      .map((w) => w.replace(/^[.]+|[.]+$/g, ''))
      .filter((w) => w.length > 2 && !STOP.has(w) && !/^d+$/.test(w)),
  );

export interface LinkReason {
  /** Products both features list. */
  products: string[];
  /** Words both titles (or tags) use, longest first. */
  words: string[];
}

/**
 * Why two similar features are linked, in terms a reader can check: the products they share, and the
 * words both use. The link itself comes from the meaning of the whole text (see the README), so it can
 * exist with neither: then it reads alike without sharing words.
 */
export function whyLinked(a: ItemSummary, b: ItemSummary, max = 3): LinkReason {
  const bp = new Set(b.products.map((p) => p.toLowerCase()));
  const products = a.products.filter((p) => bp.has(p.toLowerCase())).slice(0, max);
  const taken = wordsOf(products.join(' '));
  const wa = wordsOf(`${a.title} ${a.tags.join(' ')}`);
  const wb = wordsOf(`${b.title} ${b.tags.join(' ')}`);
  const words = [...wa]
    .filter((w) => wb.has(w) && !taken.has(w))
    .sort((x, y) => y.length - x.length || x.localeCompare(y))
    .slice(0, max);
  return { products, words };
}

/** Sphere colours by status (design tokens; planned and unknown use the muted greys). */
export const STATUS_COLOR: Record<Stage, string> = {
  planned: '#8891A5',
  'private-preview': '#C4B5FD',
  'public-preview': '#F5A524',
  'rolling-out': '#8CC4FF',
  ga: '#5AA9FF',
  retiring: '#8891A5',
  cancelled: '#4A5266',
  unknown: '#4A5266',
};
