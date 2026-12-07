// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import { dayDate, monthDate, quarterDate, type PreviewItem } from '@radar/shared';
import { createApiService } from '../src/http-api/service.js';
import { encodeResponse } from '../src/http-api/encode.js';
import { mergeItem } from '../src/ingest/merge.js';
import { MemoryStore } from '../src/storage/memoryStore.js';
import { mappedItem } from './helpers.js';

const T0 = '2026-12-01T00:00:00.000Z';

async function storeWith(...items: PreviewItem[]) {
  const store = new MemoryStore();
  await store.saveItems(items);
  return store;
}

const item = (id: string, o: Parameters<typeof mappedItem>[1] = {}) =>
  mergeItem(undefined, mappedItem(id, o), T0, { recordAdded: false }).item;

const q = (s: string) => new URLSearchParams(s);

describe('API service', () => {
  const items = [
    item('teams', { title: 'Teams thing', dates: { previewStart: monthDate(2027, 1)! } }),
    item('az', {
      source: 'azure',
      productFamily: 'Azure',
      products: ['Azure Monitor'],
      stage: 'ga',
      dates: { gaDate: monthDate(2025, 1)! },
    }),
    item('fab', {
      source: 'fabric',
      productFamily: 'Fabric',
      products: [],
      stage: 'planned',
      dates: { gaDate: quarterDate(2027, 2)! },
    }),
    item('undated', { dates: {}, stage: 'public-preview' }),
  ];

  it('filters by window, family, product, stage and text', async () => {
    const api = createApiService(await storeWith(...items));
    const ids = async (s: string) =>
      ((await api.items(q(s))).body as { items: { id: string }[] }).items.map((i) => i.id);

    expect(await ids('')).toHaveLength(4);
    expect(await ids('from=2026-06-01&to=2027-12-01')).toEqual([items[0]!.id, items[2]!.id, items[3]!.id]);
    expect(await ids('from=2026-06-01&to=2027-12-01&undated=false')).toEqual([items[0]!.id, items[2]!.id]);
    expect(await ids('families=Azure')).toEqual([items[1]!.id]);
    expect(await ids('products=Fabric::(general)')).toEqual([items[2]!.id]);
    expect(await ids('stages=planned,ga')).toEqual([items[1]!.id, items[2]!.id]);
    expect(await ids('q=teams%20thing')).toEqual([items[0]!.id]);
  });

  it('rejects bad parameters with 400', async () => {
    const api = createApiService(await storeWith());
    expect((await api.items(q('stages=nope'))).status).toBe(400);
    expect((await api.items(q('from=2027-13-45'))).status).toBe(400);
    expect((await api.items(q('from=2027-02-01&to=2027-01-01'))).status).toBe(400);
    expect((await api.items(q('families=Nope'))).status).toBe(400);
  });

  it('returns one item or 404', async () => {
    const api = createApiService(await storeWith(...items));
    expect((await api.item(items[0]!.id)).status).toBe(200);
    expect((await api.item('0000000000000000')).status).toBe(404);
    expect((await api.item('../etc')).status).toBe(404);
  });

  it('builds the product tree with counts', async () => {
    const api = createApiService(await storeWith(...items));
    const tree = (await api.products()).body as { family: string; count: number; products: unknown[] }[];
    expect(tree.map((n) => [n.family, n.count])).toEqual([
      ['Microsoft 365', 2],
      ['Azure', 1],
      ['Fabric', 1],
    ]);
    expect(tree[2]!.products).toEqual([{ name: '(general)', count: 1 }]);
  });

  it('refreshes its cache when the store version changes', async () => {
    let now = 0;
    const store = await storeWith(items[0]!);
    const api = createApiService(store, { cacheTtlMs: 1000, now: () => new Date(now) });
    const total = async () => ((await api.items(q(''))).body as { total: number }).total;
    expect(await total()).toBe(1);
    await store.saveItems([items[1]!]);
    expect(await total()).toBe(1); // still cached
    now = 2000;
    expect(await total()).toBe(2);
  });

  it('lists recent changes', async () => {
    const store = await storeWith();
    const at = new Date().toISOString();
    await store.addChanges([
      { ...mergeItem(undefined, mappedItem('1'), at, { recordAdded: true }).changes[0]! },
    ]);
    const api = createApiService(store);
    const body = (await api.changes(q('days=7'))).body as { changes: unknown[] };
    expect(body.changes).toHaveLength(1);
    expect((await api.changes(q('since=garbage'))).status).toBe(400);
  });
});

describe('encodeResponse', () => {
  it('gzips large bodies only when accepted', () => {
    const big = { status: 200, body: { x: 'a'.repeat(5000) } };
    expect(encodeResponse(big, 'gzip, br').headers['Content-Encoding']).toBe('gzip');
    expect(encodeResponse(big, undefined).headers['Content-Encoding']).toBeUndefined();
    expect(encodeResponse({ status: 200, body: {} }, 'gzip').headers['Content-Encoding']).toBeUndefined();
  });
});

describe('dates sanity', () => {
  it('dayDate is usable in fixtures', () => expect(dayDate(2026, 12, 5)?.label).toBe('5 Dec 2026'));
});
