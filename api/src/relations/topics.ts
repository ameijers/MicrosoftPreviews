// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { createHash } from 'node:crypto';
import {
  matchesFilter,
  termsOf,
  type ItemSummary,
  type RelationsGraph,
  type Topic,
  type TopicsFile,
} from '@radar/shared';

/**
 * Topics: features that read alike, found in the similarity network the relations run already builds
 * (each item's nearest neighbours). Close neighbours become weighted links, and the Louvain method
 * groups items that link more among themselves than with the rest. Large groups are split again, and
 * small or loose ones are dropped, so a topic is a handful to a few dozen features that are clearly
 * about the same thing ("passkeys", "PHP runtime retirements"), whichever family they're in.
 */

/** Bump when the method changes, so stored topics are rebuilt. */
export const TOPICS_VERSION = 2;
/** The years the app shows: topics are made from features in them only. */
export const TOPICS_FROM = '2024-01-01';
export const TOPICS_TO = '2028-12-31';
/** Similarity at which two neighbours are linked in the topic network. */
const EDGE_MIN = 0.6;
const RESOLUTION = 1;
const MIN_SIZE = 4;
const MAX_SIZE = 60;
/** Mean similarity of the members to the topic's centre, below which a group isn't a topic. */
const MIN_COHESION = 0.62;
/** A topic keeps an earlier topic's id when this share of members is the same (Jaccard). */
const KEEP_ID = 0.4;
const MAX_TERMS = 5;
/**
 * Words that are fine in a title but say nothing as a topic's name: family names, regions, months,
 * and words like "additional" or "effective".
 */
const NAME_STOP = new Set(
  (
    'azure microsoft data cloud service services app apps west east north south central europe us uk asia ' +
    'region regions government china gov dod additional effective start starting day days month months ' +
    'year years week january february march april may june july august september october november december ' +
    'jan feb mar apr jun jul aug sep sept oct nov dec version versions action required important ' +
    'customers customer organizations admins admin teams? m365 365 option level new rolling begin portal'
  )
    .split(' ')
    .filter((w) => !w.endsWith('?')),
);

/** Per node: neighbour → link weight. Undirected: both directions are present. */
export type Network = Map<number, number>[];

/** One round of moving nodes to the neighbouring community that gains the most modularity. */
function localMoving(g: Network, resolution: number): { comm: number[]; moved: boolean } {
  const n = g.length;
  const k = new Float64Array(n);
  g.forEach((nb, i) => nb.forEach((w) => (k[i] = k[i]! + w)));
  const m2 = k.reduce((a, b) => a + b, 0);
  const comm = Array.from({ length: n }, (_, i) => i);
  const tot = Float64Array.from(k);
  let moved = false;
  if (m2 === 0) return { comm, moved };
  for (let pass = 0; pass < 30; pass++) {
    let changes = 0;
    for (let i = 0; i < n; i++) {
      const ci = comm[i]!;
      const toComm = new Map<number, number>();
      g[i]!.forEach((w, j) => {
        if (j !== i) toComm.set(comm[j]!, (toComm.get(comm[j]!) ?? 0) + w);
      });
      tot[ci] = tot[ci]! - k[i]!;
      let best = ci;
      let gain = (toComm.get(ci) ?? 0) - (resolution * tot[ci]! * k[i]!) / m2;
      for (const [c, w] of toComm) {
        const g2 = w - (resolution * tot[c]! * k[i]!) / m2;
        if (g2 > gain + 1e-12) {
          gain = g2;
          best = c;
        }
      }
      tot[best] = tot[best]! + k[i]!;
      if (best !== ci) {
        comm[i] = best;
        changes++;
        moved = true;
      }
    }
    if (!changes) break;
  }
  return { comm, moved };
}

/** The Louvain method: a community label per node (deterministic for the same network). */
export function louvain(network: Network, resolution = RESOLUTION): number[] {
  let labels = network.map((_, i) => i);
  let g = network;
  for (let level = 0; level < 12; level++) {
    const { comm, moved } = localMoving(g, resolution);
    if (!moved) break;
    const renum = new Map<number, number>();
    const c = comm.map((x) => {
      if (!renum.has(x)) renum.set(x, renum.size);
      return renum.get(x)!;
    });
    labels = labels.map((l) => c[l]!);
    const next: Network = Array.from({ length: renum.size }, () => new Map());
    g.forEach((nb, i) =>
      nb.forEach((w, j) => {
        const m = next[c[i]!]!;
        m.set(c[j]!, (m.get(c[j]!) ?? 0) + w);
      }),
    );
    g = next;
  }
  return labels;
}

/** Groups of node indexes, splitting any larger than `max` with a finer resolution. */
export function communities(
  network: Network,
  max = MAX_SIZE,
  resolution = RESOLUTION,
  depth = 0,
): number[][] {
  const labels = louvain(network, resolution);
  const groups = new Map<number, number[]>();
  labels.forEach((l, i) => groups.set(l, [...(groups.get(l) ?? []), i]));
  const out: number[][] = [];
  for (const members of groups.values()) {
    if (members.length <= max || depth >= 4) {
      out.push(members);
      continue;
    }
    // The group's own network, renumbered, split again.
    const at = new Map(members.map((m, k) => [m, k]));
    const sub: Network = members.map((m) => {
      const nb = new Map<number, number>();
      network[m]!.forEach((w, j) => {
        const k = at.get(j);
        if (k !== undefined) nb.set(k, w);
      });
      return nb;
    });
    for (const part of communities(sub, max, resolution * 2, depth + 1))
      out.push(part.map((k) => members[k]!));
  }
  return out;
}

/** The similarity network: neighbours at or above EDGE_MIN, linked both ways. */
export function networkOf(graph: RelationsGraph, keep: (id: string) => boolean): Network {
  const net: Network = graph.ids.map(() => new Map());
  graph.neighbors.forEach((pairs, i) => {
    if (!keep(graph.ids[i]!)) return;
    for (let p = 0; p < pairs.length; p += 2) {
      const j = pairs[p]!;
      const s = pairs[p + 1]! / 1000;
      if (s < EDGE_MIN || j === i || !keep(graph.ids[j]!)) continue;
      // Stronger similarity counts for much more, so loosely linked chains don't merge.
      const w = (s - EDGE_MIN + 0.05) ** 2;
      net[i]!.set(j, Math.max(net[i]!.get(j) ?? 0, w));
      net[j]!.set(i, Math.max(net[j]!.get(i) ?? 0, w));
    }
  });
  return net;
}

const splitWords = (text: string) => text.split(/[^A-Za-z0-9+#.]+/).map((w) => w.replace(/^\.+|\.+$/g, ''));

/** Most common way each lower-case word is written in the titles ("entra" → "Entra", "php" → "PHP"). */
function surfaceForms(titles: string[]): Map<string, string> {
  const counts = new Map<string, Map<string, number>>();
  for (const t of titles)
    for (const w of splitWords(t)) {
      const lw = w.toLowerCase();
      const m = counts.get(lw) ?? new Map<string, number>();
      // Prefer forms that aren't capitalised only because they start a title.
      m.set(w, (m.get(w) ?? 0) + 1);
      counts.set(lw, m);
    }
  const out = new Map<string, string>();
  counts.forEach((m, lw) => {
    const forms = [...m.entries()].sort((a, b) => b[1] - a[1] || (a[0] === lw ? -1 : 1));
    out.set(lw, forms[0]![0]);
  });
  return out;
}

export interface TopicName {
  label: string;
  terms: string[];
  products: string[];
}

/**
 * Names a group: the products most members list, and the words and word pairs that are common in the
 * group but rare elsewhere (tf-idf on titles), written as the titles write them.
 */
export function nameTopic(members: ItemSummary[], df: Map<string, number>, total: number): TopicName {
  const size = members.length;
  const productCount = new Map<string, number>();
  for (const m of members)
    for (const p of new Set(m.products)) productCount.set(p, (productCount.get(p) ?? 0) + 1);
  const products = [...productCount.entries()]
    .filter(([, c]) => c >= size / 3)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([p]) => p);
  const dominant = products[0] && productCount.get(products[0])! >= size / 2 ? products[0] : undefined;

  const tf = new Map<string, number>();
  for (const m of members) for (const t of termsOf(m.title)) tf.set(t, (tf.get(t) ?? 0) + 1);
  const need = Math.max(2, Math.ceil(size * 0.2));
  const ranked = [...tf.entries()]
    .filter(([, c]) => c >= need)
    .map(([t, c]) => ({
      t,
      score: (c / size) * Math.log(total / (df.get(t) ?? 1)) * (t.includes(' ') ? 1.3 : 1),
    }))
    .sort((a, b) => b.score - a.score || a.t.localeCompare(b.t));
  // Words already said by the products or a chosen pair don't need saying again.
  const said = new Set(products.flatMap((p) => p.toLowerCase().split(/[^a-z0-9+#.]+/)));
  const terms: string[] = [];
  for (const { t } of ranked) {
    const words = t.split(' ');
    if (words.every((w) => said.has(w) || NAME_STOP.has(w))) continue;
    if (NAME_STOP.has(words[0]!) || NAME_STOP.has(words[words.length - 1]!)) continue;
    // "agents" after "agent" (or the other way round) says nothing new.
    const single = (x: string) => x.replace(/s$/, '');
    if (terms.some((x) => single(x) === single(t))) continue;
    if (terms.some((x) => x.includes(' ') && x.split(' ').includes(t))) continue;
    // A pair replaces the single words it contains.
    if (words.length > 1)
      for (let k = terms.length - 1; k >= 0; k--) if (words.includes(terms[k]!)) terms.splice(k, 1);
    terms.push(t);
    words.forEach((w) => said.add(w));
    if (terms.length >= MAX_TERMS) break;
  }
  const forms = surfaceForms(members.map((m) => m.title));
  const write = (t: string) =>
    t
      .split(' ')
      .map((w) => forms.get(w) ?? w)
      .join(' ');
  const shown = terms.map(write);
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const label = dominant
    ? shown.length
      ? `${dominant} · ${shown.slice(0, 2).join(', ')}`
      : dominant
    : shown.length
      ? cap(shown.slice(0, 3).join(', '))
      : (products[0] ?? members[0]?.productFamily ?? 'Topic');
  return { label, terms: shown, products };
}

const idOf = (members: string[]) =>
  't' +
  createHash('sha1')
    .update([...members].sort().slice(0, 12).join(','))
    .digest('hex')
    .slice(0, 11);

/** Topic ids carried over from the previous run when most members are the same. */
function keepIds(topics: Topic[], previous?: TopicsFile): void {
  if (!previous?.topics.length) return;
  const prev = previous.topics.map((t) => ({ id: t.id, set: new Set(t.members) }));
  const taken = new Set<string>();
  // Biggest first, so a large topic that split keeps its id on the larger part.
  for (const t of [...topics].sort((a, b) => b.members.length - a.members.length)) {
    let best: { id: string; j: number } | undefined;
    for (const p of prev) {
      if (taken.has(p.id)) continue;
      const inter = t.members.reduce((n, m) => n + (p.set.has(m) ? 1 : 0), 0);
      if (!inter) continue;
      const j = inter / (t.members.length + p.set.size - inter);
      if (j >= KEEP_ID && (!best || j > best.j)) best = { id: p.id, j };
    }
    if (best) {
      taken.add(best.id);
      t.id = best.id;
    }
  }
  // A new id that happens to equal a kept one (practically impossible) gets a suffix.
  const seen = new Set<string>();
  for (const t of topics) {
    while (seen.has(t.id)) t.id += 'x';
    seen.add(t.id);
  }
}

export interface TopicsInput {
  graph: RelationsGraph;
  /** Unit-length vector per item id. */
  vector: (id: string) => Float32Array | undefined;
  summaries: ItemSummary[];
  previous?: TopicsFile;
  now: Date;
}

export function buildTopics({ graph, vector, summaries, previous, now }: TopicsInput): TopicsFile {
  // The features the app shows: dated within its years.
  const shown = summaries.filter((s) => matchesFilter(s, { from: TOPICS_FROM, to: TOPICS_TO }));
  const byId = new Map(shown.map((s) => [s.id, s]));
  const net = networkOf(graph, (id) => byId.has(id));
  const df = new Map<string, number>();
  for (const s of shown) for (const t of termsOf(s.title)) df.set(t, (df.get(t) ?? 0) + 1);

  const topics: Topic[] = [];
  for (const group of communities(net)) {
    if (group.length < MIN_SIZE) continue;
    const ids = group.map((i) => graph.ids[i]!).filter((id) => byId.has(id));
    const vecs = ids.map((id) => vector(id));
    if (ids.length < MIN_SIZE || vecs.some((v) => !v)) continue;
    const dims = vecs[0]!.length;
    const centre = new Float32Array(dims);
    for (const v of vecs) for (let d = 0; d < dims; d++) centre[d] = centre[d]! + v![d]!;
    const norm = Math.hypot(...centre) || 1;
    for (let d = 0; d < dims; d++) centre[d] = centre[d]! / norm;
    const sims = vecs.map((v) => v!.reduce((s, x, d) => s + x * centre[d]!, 0));
    const cohesion = sims.reduce((a, b) => a + b, 0) / sims.length;
    if (cohesion < MIN_COHESION) continue;
    const order = ids
      .map((id, k) => ({ id, s: sims[k]! }))
      .sort((a, b) => b.s - a.s || a.id.localeCompare(b.id));
    const members = order.map((o) => o.id);
    const name = nameTopic(
      members.map((id) => byId.get(id)!),
      df,
      shown.length,
    );
    topics.push({ id: idOf(members), ...name, members, cohesion: Math.round(cohesion * 1000) / 1000 });
  }
  keepIds(topics, previous);
  topics.sort((a, b) => b.members.length - a.members.length || a.label.localeCompare(b.label));
  return { model: graph.model, version: TOPICS_VERSION, generatedAt: now.toISOString(), topics };
}
