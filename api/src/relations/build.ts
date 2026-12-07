// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { UMAP } from 'umap-js';
import type { ItemSummary, PreviewItem, RelationsGraph } from '@radar/shared';
import type { Logger } from '../adapters/types.js';
import type { ItemStore } from '../storage/types.js';
import { MODEL_ID, type Embedder } from './embedder.js';
import type { RelationsStore, VectorSet } from './store.js';
import { buildTopics, TOPICS_VERSION } from './topics.js';

/** Neighbours kept per item in the graph (the UI filters further by score). */
export const GRAPH_NEIGHBORS = 10;
/** Below this similarity a neighbour isn't worth keeping at all. */
export const MIN_SCORE = 0.3;
/** Neighbours UMAP uses to shape the layout. */
const UMAP_NEIGHBORS = 15;

/** The text that represents an item: title, products and a plain-text summary (the model reads ~256 tokens). */
export function itemText(
  item: Pick<PreviewItem, 'title' | 'products' | 'summary' | 'descriptionHtml'>,
): string {
  const body =
    item.summary?.trim() ||
    item.descriptionHtml
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;|&amp;|&lt;|&gt;|&quot;|&#39;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  return `${item.title}. ${item.products.join(', ')}. ${body}`.slice(0, 1200);
}

/** int8 quantisation of a unit vector; plenty for cosine similarity and 4× smaller than float32. */
export function quantize(v: Float32Array, out: Int8Array, offset: number): void {
  for (let d = 0; d < v.length; d++) out[offset + d] = Math.max(-127, Math.min(127, Math.round(v[d]! * 127)));
}

/** Back to unit-length float vectors. */
export function dequantize(set: VectorSet): Float32Array[] {
  const { dims, data } = set;
  return set.ids.map((_, i) => {
    const v = new Float32Array(dims);
    let norm = 0;
    for (let d = 0; d < dims; d++) {
      v[d] = data[i * dims + d]! / 127;
      norm += v[d]! * v[d]!;
    }
    norm = Math.sqrt(norm) || 1;
    for (let d = 0; d < dims; d++) v[d]! /= norm;
    return v;
  });
}

/**
 * Exact k nearest neighbours by cosine similarity (vectors are unit length, so a dot product).
 * O(n²·d): about a minute for 15,000 items, and only run when vectors changed.
 */
export function nearestNeighbors(
  vectors: Float32Array[],
  k: number,
): { index: number[][]; score: number[][] } {
  const n = vectors.length;
  const dims = vectors[0]?.length ?? 0;
  const index = Array.from({ length: n }, () => [] as number[]);
  const score = Array.from({ length: n }, () => [] as number[]);
  const push = (i: number, j: number, s: number) => {
    const sc = score[i]!;
    const ix = index[i]!;
    if (sc.length === k && s <= sc[k - 1]!) return;
    let p = sc.length < k ? sc.length : k - 1;
    while (p > 0 && sc[p - 1]! < s) p--;
    sc.splice(p, 0, s);
    ix.splice(p, 0, j);
    if (sc.length > k) {
      sc.pop();
      ix.pop();
    }
  };
  for (let i = 0; i < n; i++) {
    const a = vectors[i]!;
    for (let j = i + 1; j < n; j++) {
      const b = vectors[j]!;
      let s = 0;
      for (let d = 0; d < dims; d++) s += a[d]! * b[d]!;
      push(i, j, s);
      push(j, i, s);
    }
  }
  return { index, score };
}

/** A small seeded PRNG, so the same data gives the same layout. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 3D layout with UMAP over the precomputed neighbours, scaled to roughly −100…100 on each axis. */
export function layout3d(vectors: Float32Array[], knn: { index: number[][]; score: number[][] }): number[] {
  const n = vectors.length;
  if (n === 0) return [];
  // UMAP needs clearly more points than neighbours; tiny sets (tests, a fresh seed) use the first
  // three vector dimensions, which still keeps identical texts together.
  if (n < 20) return vectors.flatMap((v) => [0, 1, 2].map((d) => Math.round((v[d] ?? 0) * 1000) / 10));
  const k = Math.min(UMAP_NEIGHBORS, n - 1);
  const umap = new UMAP({ nComponents: 3, nNeighbors: k + 1, minDist: 0.15, random: mulberry32(42) });
  // UMAP expects each point's own index first, at distance 0.
  umap.setPrecomputedKNN(
    knn.index.map((ix, i) => [i, ...ix.slice(0, k)]),
    knn.score.map((sc) => [0, ...sc.slice(0, k).map((s) => Math.max(0, 1 - s))]),
  );
  const embedding = umap.fit(vectors.map((v) => Array.from(v)));
  let max = 0;
  const center = [0, 1, 2].map((c) => embedding.reduce((s, p) => s + p[c]!, 0) / n);
  for (const p of embedding) for (let c = 0; c < 3; c++) max = Math.max(max, Math.abs(p[c]! - center[c]!));
  const scale = max > 0 ? 100 / max : 1;
  return embedding.flatMap((p) => p.map((x, c) => Math.round((x - center[c]!) * scale * 10) / 10));
}

export function buildGraph(set: VectorSet, now: Date): RelationsGraph {
  const vectors = dequantize(set);
  const knn = nearestNeighbors(vectors, Math.max(GRAPH_NEIGHBORS, UMAP_NEIGHBORS));
  const positions = layout3d(vectors, knn);
  const neighbors = knn.index.map((ix, i) =>
    ix.slice(0, GRAPH_NEIGHBORS).flatMap((j, p) => {
      const s = knn.score[i]![p]!;
      return s >= MIN_SCORE ? [j, Math.round(s * 1000)] : [];
    }),
  );
  return { model: set.model, generatedAt: now.toISOString(), ids: set.ids, positions, neighbors };
}

export interface RelationsOptions {
  store: ItemStore;
  relations: RelationsStore;
  /** Loaded only when something needs embedding. */
  embedder: () => Promise<Embedder>;
  logger: Logger;
  now?: () => Date;
  /** Stop embedding after this long and continue next run (the Functions timeout is 30 minutes). */
  timeBudgetMs?: number;
  /** Rebuild the graph even when no vector changed. */
  force?: boolean;
}

export interface RelationsResult {
  items: number;
  embedded: number;
  removed: number;
  pending: number;
  graph: 'rebuilt' | 'unchanged' | 'deferred';
  topics: 'rebuilt' | 'unchanged' | 'skipped';
  durationMs: number;
}

const EMBED_CHUNK = 64;

/**
 * Brings the vectors up to date with the store (new and changed items embedded, removed ones dropped)
 * and rebuilds the graph when anything changed.
 */
export async function runRelations(opts: RelationsOptions): Promise<RelationsResult> {
  const now = opts.now ?? (() => new Date());
  const started = Date.now();
  const budget = opts.timeBudgetMs ?? Infinity;
  const summaries: ItemSummary[] = await opts.store.loadSummaries();
  const stored = await opts.relations.loadVectors();
  const usable = stored && stored.model === MODEL_ID ? stored : undefined;
  const dims = usable?.dims ?? 384;

  // id → [version, vector slice]
  const vectors = new Map<string, { version: string; data: Int8Array }>();
  if (usable) {
    usable.ids.forEach((id, i) =>
      vectors.set(id, { version: usable.versions[i]!, data: usable.data.subarray(i * dims, (i + 1) * dims) }),
    );
  }
  const active = new Set(summaries.map((s) => s.id));
  let removed = 0;
  for (const id of [...vectors.keys()]) {
    if (!active.has(id)) {
      vectors.delete(id);
      removed++;
    }
  }
  const todo = summaries.filter((s) => vectors.get(s.id)?.version !== s.lastModified);

  let embedded = 0;
  const toSet = (): VectorSet => {
    const ids = [...vectors.keys()];
    const data = new Int8Array(ids.length * dims);
    ids.forEach((id, i) => data.set(vectors.get(id)!.data, i * dims));
    return { model: MODEL_ID, dims, ids, versions: ids.map((id) => vectors.get(id)!.version), data };
  };

  if (todo.length) {
    opts.logger.info('relations: embedding items', { count: todo.length });
    const embedder = await opts.embedder();
    for (let i = 0; i < todo.length; i += EMBED_CHUNK) {
      if (Date.now() - started > budget) break;
      const chunk = todo.slice(i, i + EMBED_CHUNK);
      const full = await Promise.all(chunk.map((s) => opts.store.getItem(s.id)));
      const ready = chunk.flatMap((s, j) => (full[j] ? [{ s, item: full[j] }] : []));
      const out = await embedder.embed(ready.map((r) => itemText(r.item)));
      ready.forEach(({ s }, j) => {
        const data = new Int8Array(dims);
        quantize(out[j]!, data, 0);
        vectors.set(s.id, { version: s.lastModified, data });
      });
      embedded += ready.length;
      // Save progress now and then, so a timeout doesn't lose the work.
      if (embedded % 2048 < EMBED_CHUNK) await opts.relations.saveVectors(toSet());
    }
  }

  const pending = summaries.filter((s) => vectors.get(s.id)?.version !== s.lastModified).length;
  const changed = embedded > 0 || removed > 0;
  if (changed) await opts.relations.saveVectors(toSet());

  let graph: RelationsResult['graph'] = 'unchanged';
  const existing = await opts.relations.loadGraph();
  let current = existing && existing.model === MODEL_ID ? existing : undefined;
  if (changed || opts.force || !existing || existing.model !== MODEL_ID) {
    if (pending > 0 && existing) {
      graph = 'deferred'; // finish embedding first; the old map stays up meanwhile
    } else {
      current = buildGraph(toSet(), now());
      await opts.relations.saveGraph(current);
      graph = 'rebuilt';
    }
  }

  // Topics follow the graph: rebuilt with it, or when missing or made by an older method.
  let topics: RelationsResult['topics'] = 'skipped';
  if (current) {
    const previous = await opts.relations.loadTopics();
    const stale = !previous || previous.version !== TOPICS_VERSION || previous.model !== current.model;
    if (graph === 'rebuilt' || stale || opts.force) {
      const unit = (data: Int8Array) => {
        const v = new Float32Array(data.length);
        let norm = 0;
        for (let d = 0; d < data.length; d++) {
          v[d] = data[d]! / 127;
          norm += v[d]! * v[d]!;
        }
        norm = Math.sqrt(norm) || 1;
        for (let d = 0; d < data.length; d++) v[d] = v[d]! / norm;
        return v;
      };
      const file = buildTopics({
        graph: current,
        vector: (id) => {
          const v = vectors.get(id);
          return v ? unit(v.data) : undefined;
        },
        summaries,
        ...(previous && previous.version === TOPICS_VERSION ? { previous } : {}),
        now: now(),
      });
      await opts.relations.saveTopics(file);
      topics = 'rebuilt';
      opts.logger.info('topics rebuilt', { topics: file.topics.length });
    } else topics = 'unchanged';
  }
  const result = {
    items: vectors.size,
    embedded,
    removed,
    pending,
    graph,
    topics,
    durationMs: Date.now() - started,
  };
  opts.logger.info('relations finished', { ...result });
  return result;
}
