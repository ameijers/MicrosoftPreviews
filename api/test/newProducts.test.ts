// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import type { SourceAdapter } from '../src/adapters/types.js';
import { detectNewProducts } from '../src/ingest/products.js';
import { runIngestion, type IngestOptions } from '../src/ingest/run.js';
import { FileSnapshotStore, MemoryStore } from '../src/storage/memoryStore.js';
import { fakeAdapter, mappedItem, noNetwork, silentLogger } from './helpers.js';

const T0 = '2026-12-01T00:00:00.000Z';

describe('detectNewProducts', () => {
  const ctx = { at: T0, source: 'm365' as const, record: true };

  it('reports each unknown name once, case-insensitively, and remembers it', () => {
    const known = new Set(['microsoft teams']);
    const items = [
      mappedItem('1', { products: ['Microsoft Teams', 'Microsoft Loop'] }),
      mappedItem('2', { products: ['microsoft loop ', 'Microsoft Purview'] }),
    ];
    const events = detectNewProducts(items, known, ctx);
    expect(events.map((e) => [e.to, e.itemId])).toEqual([
      ['Microsoft Loop', mappedItem('1').id],
      ['Microsoft Purview', mappedItem('2').id],
    ]);
    expect(events[0]).toMatchObject({ type: 'new-product', products: ['Microsoft Loop'], from: null });
    expect(known.has('microsoft loop')).toBe(true);
    expect(detectNewProducts(items, known, ctx)).toEqual([]);
  });

  it('uses a stable id per product name', () => {
    const a = detectNewProducts([mappedItem('1', { products: ['Contoso'] })], new Set(), ctx);
    const b = detectNewProducts([mappedItem('9', { products: ['contoso'] })], new Set(), {
      ...ctx,
      at: '2027-01-01T00:00:00.000Z',
    });
    expect(a[0]!.id).toBe(b[0]!.id);
    expect(a[0]!.id).toMatch(/^new-product:[0-9a-f]{16}$/);
  });

  it('flags names that matched no family rule, only for rule-based sources', () => {
    const items = [mappedItem('1', { products: ['Microsoft Purview', 'Brand New Thing'] })];
    const events = detectNewProducts(items, new Set(), ctx);
    expect(events.map((e) => e.familyByFallback)).toEqual([undefined, true]);
    const azure = detectNewProducts(
      [mappedItem('1', { source: 'azure', products: ['Brand New Thing'] })],
      new Set(),
      {
        ...ctx,
        source: 'azure',
      },
    );
    expect(azure[0]!.familyByFallback).toBeUndefined();
  });

  it('learns names without events when not recording (first load)', () => {
    const known = new Set<string>();
    expect(detectNewProducts([mappedItem('1')], known, { ...ctx, record: false })).toEqual([]);
    expect(known.has('microsoft teams')).toBe(true);
  });
});

describe('runIngestion: new products', () => {
  it('records nothing on the first load, then one event per new name across sources, without repeats', async () => {
    const clock = { now: new Date(T0) };
    const m365 = { items: [mappedItem('1')] };
    const azure = { items: [mappedItem('a', { source: 'azure', products: ['Azure Functions'] })] };
    const store = new MemoryStore();
    const opts: IngestOptions = {
      adapters: [fakeAdapter('m365', m365), fakeAdapter('azure', azure)] as SourceAdapter[],
      store,
      snapshots: new FileSnapshotStore(),
      http: noNetwork,
      logger: silentLogger,
      now: () => clock.now,
    };

    const first = await runIngestion(opts);
    expect(first.every((r) => r.newProducts === undefined)).toBe(true);
    expect(await store.listChanges({ types: ['new-product'] })).toEqual([]);

    // Both sources mention the same new product; Azure also knows Teams (an m365 product) already.
    clock.now = new Date('2026-12-01T07:00:00Z');
    m365.items = [mappedItem('2', { products: ['Microsoft Teams', 'Microsoft Loop'] })];
    azure.items = [mappedItem('b', { source: 'azure', products: ['Microsoft Loop', 'Microsoft Teams'] })];
    const second = await runIngestion(opts);
    expect(second.map((r) => r.newProducts)).toEqual([['Microsoft Loop'], undefined]);

    const events = await store.listChanges({ types: ['new-product'] });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ to: 'Microsoft Loop', itemId: mappedItem('2').id, source: 'm365' });

    // The next run knows it from the stored items.
    clock.now = new Date('2026-12-01T14:00:00Z');
    m365.items = [mappedItem('3', { products: ['Microsoft Loop'] })];
    expect((await runIngestion(opts))[0]?.newProducts).toBeUndefined();
    expect(await store.listChanges({ types: ['new-product'] })).toHaveLength(1);
  });
});
