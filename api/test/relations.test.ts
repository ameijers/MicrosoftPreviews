// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import { SAME_FEATURE_SCORE, toSummary, type PreviewItem } from '@radar/shared';
import { mergeItem } from '../src/ingest/merge.js';
import { createApiService, relatedItems } from '../src/http-api/service.js';
import {
  buildGraph,
  dequantize,
  itemText,
  nearestNeighbors,
  quantize,
  runRelations,
} from '../src/relations/build.js';
import { meanPool, MODEL_ID, type Embedder } from '../src/relations/embedder.js';
import { FileRelationsStore, type VectorSet } from '../src/relations/store.js';
import { MemoryStore } from '../src/storage/memoryStore.js';
import { mappedItem, silentLogger } from './helpers.js';

const T0 = '2026-12-01T00:00:00.000Z';

const unit = (v: number[]) => {
  const n = Math.hypot(...v);
  return Float32Array.from(v.map((x) => x / n));
};

/** Deterministic fake: the vector depends on which topic words the text contains. */
function fakeEmbedder(calls: string[][] = []): Embedder {
  const topics = ['purview', 'teams', 'kubernetes', 'fabric'];
  return {
    model: MODEL_ID,
    dims: 4,
    async embed(texts) {
      calls.push(texts);
      return texts.map((t) => unit(topics.map((w) => (t.toLowerCase().includes(w) ? 1 : 0.05))));
    },
  };
}

function setOf(vectors: Float32Array[]): VectorSet {
  const dims = vectors[0]!.length;
  const data = new Int8Array(vectors.length * dims);
  vectors.forEach((v, i) => quantize(v, data, i * dims));
  return {
    model: MODEL_ID,
    dims,
    ids: vectors.map((_, i) => `id${i}`),
    versions: vectors.map(() => T0),
    data,
  };
}

describe('vectors', () => {
  it('mean-pools only unmasked tokens and normalises', () => {
    // batch 1, 3 tokens, 2 dims; the third token is padding.
    const out = meanPool(Float32Array.from([1, 0, 3, 0, 100, 100]), [[1, 1, 0]], 3, 2);
    expect(Array.from(out[0]!)).toEqual([1, 0]);
  });

  it('survives int8 quantisation with tiny error', () => {
    const v = unit([0.3, -0.2, 0.9, 0.1]);
    const back = dequantize(setOf([v]))[0]!;
    v.forEach((x, d) => expect(back[d]).toBeCloseTo(x, 1));
  });

  it('finds exact nearest neighbours, best first', () => {
    const vs = [unit([1, 0, 0]), unit([0.9, 0.1, 0]), unit([0, 1, 0]), unit([0.8, 0.3, 0])];
    const { index, score } = nearestNeighbors(vs, 2);
    expect(index[0]).toEqual([1, 3]);
    expect(score[0]![0]).toBeGreaterThan(score[0]![1]!);
    expect(index[2]![0]).toBe(3);
  });

  it('uses title, products and plain text', () => {
    expect(
      itemText({
        title: 'DLP for Copilot',
        products: ['Microsoft Purview'],
        summary: '',
        descriptionHtml: '<p>Block <b>sensitive</b>&nbsp;data</p>',
      }),
    ).toBe('DLP for Copilot. Microsoft Purview. Block sensitive data');
  });

  it('builds a graph with positions for every item and scored neighbours', () => {
    const vs = Array.from({ length: 30 }, (_, i) =>
      unit([i % 3 === 0 ? 1 : 0.1, i % 3 === 1 ? 1 : 0.1, i % 3 === 2 ? 1 : 0.1, i / 100]),
    );
    const g = buildGraph(setOf(vs), new Date(T0));
    expect(g.positions).toHaveLength(90);
    expect(g.positions.every(Number.isFinite)).toBe(true);
    // Item 0's best neighbour is another item of the same topic (index divisible by 3).
    expect(g.neighbors[0]![0]! % 3).toBe(0);
    expect(g.neighbors[0]![1]).toBeGreaterThan(900);
  });
});

describe('runRelations', () => {
  async function storeWith(items: PreviewItem[]) {
    const store = new MemoryStore();
    await store.saveItems(items);
    return store;
  }
  const item = (id: string, title: string, at = T0) =>
    mergeItem(undefined, mappedItem(id, { title }), at, { recordAdded: false }).item;

  it('embeds new items, skips unchanged ones, re-embeds changed ones and drops removed ones', async () => {
    const calls: string[][] = [];
    const relations = new FileRelationsStore();
    const store = await storeWith([
      item('1', 'Purview DLP'),
      item('2', 'Purview labels'),
      item('3', 'Teams town halls'),
      item('4', 'Kubernetes fleet'),
    ]);
    const opts = { store, relations, embedder: async () => fakeEmbedder(calls), logger: silentLogger };

    const first = await runRelations(opts);
    expect(first).toMatchObject({ items: 4, embedded: 4, removed: 0, pending: 0, graph: 'rebuilt' });

    const second = await runRelations(opts);
    expect(second).toMatchObject({ embedded: 0, graph: 'unchanged' });
    expect(calls).toHaveLength(1);

    await store.saveItems([item('3', 'Teams webinars', '2026-12-02T00:00:00.000Z')]);
    const removed = item('4', 'Kubernetes fleet');
    removed.removedAt = T0;
    await store.saveItems([removed]);
    const third = await runRelations(opts);
    expect(third).toMatchObject({ items: 3, embedded: 1, removed: 1, graph: 'rebuilt' });

    const graph = (await relations.loadGraph())!;
    const summaries = await store.loadSummaries();
    const byId = new Map(summaries.map((s) => [s.id, s]));
    const purview = summaries.find((s) => s.title === 'Purview DLP')!;
    const related = relatedItems(graph, purview.id, byId);
    expect(related[0]).toMatchObject({ title: 'Purview labels', kind: 'similar' });
  });

  it('marks very similar items from another source as the same feature', () => {
    const a = toSummary(item('1', 'x'));
    const b = { ...toSummary(item('2', 'y')), source: 'learn' as const };
    const graph = {
      model: MODEL_ID,
      generatedAt: T0,
      ids: [a.id, b.id],
      positions: [0, 0, 0, 1, 1, 1],
      neighbors: [
        [1, Math.round(SAME_FEATURE_SCORE * 1000) + 10],
        [0, 400],
      ],
    };
    const byId = new Map([
      [a.id, a],
      [b.id, b],
    ]);
    expect(relatedItems(graph, a.id, byId)[0]!.kind).toBe('same-feature');
    // Below the related threshold: not listed.
    expect(relatedItems(graph, b.id, byId)).toEqual([]);
  });

  it('is served by the API, and says when the map is not built yet', async () => {
    const store = await storeWith([item('1', 'Purview DLP'), item('2', 'Purview labels')]);
    const relations = new FileRelationsStore();
    const api = createApiService(store, { relations, cacheTtlMs: 0 });
    expect((await api.graph()).status).toBe(404);
    const id = (await store.loadSummaries())[0]!.id;
    expect((await api.related(id)).body).toMatchObject({ available: false, items: [] });

    await runRelations({ store, relations, embedder: async () => fakeEmbedder(), logger: silentLogger });
    const fresh = createApiService(store, { relations, cacheTtlMs: 0 });
    const graph = await fresh.graph();
    expect(graph.status).toBe(200);
    expect((graph.body as { ids: string[] }).ids).toHaveLength(2);
    expect((await fresh.related(id)).body).toMatchObject({ available: true });
  });
});
