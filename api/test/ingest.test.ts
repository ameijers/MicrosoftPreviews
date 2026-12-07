// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import { monthDate, type MappedItem } from '@radar/shared';
import type { SourceAdapter } from '../src/adapters/types.js';
import { markRemoved, mergeItem, stableStringify } from '../src/ingest/merge.js';
import { runIngestion, type IngestOptions } from '../src/ingest/run.js';
import { FileSnapshotStore, MemoryStore, snapshotPath } from '../src/storage/memoryStore.js';
import { fakeAdapter, mappedItem, noNetwork, silentLogger } from './helpers.js';

const T0 = '2026-12-01T00:00:00.000Z';
const T1 = '2026-12-02T00:00:00.000Z';

describe('mergeItem', () => {
  it('creates a new item with firstSeen and no history', () => {
    const r = mergeItem(undefined, mappedItem('1'), T0, { recordAdded: true });
    expect(r.item).toMatchObject({ firstSeen: T0, lastModified: T0, history: [] });
    expect(r.changes.map((c) => c.type)).toEqual(['added']);
  });

  it('does not emit "added" during a first load', () => {
    expect(mergeItem(undefined, mappedItem('1'), T0, { recordAdded: false }).changes).toEqual([]);
  });

  it('reports unchanged items as unchanged, regardless of key order', () => {
    const first = mergeItem(undefined, mappedItem('1'), T0, { recordAdded: false }).item;
    const reordered = JSON.parse(stableStringify(mappedItem('1'))) as MappedItem;
    const r = mergeItem(first, reordered, T1, { recordAdded: true });
    expect(r.changed).toBe(false);
    expect(r.item.lastModified).toBe(T0);
  });

  it('records stage, date and title changes in history and as change events', () => {
    const first = mergeItem(undefined, mappedItem('1'), T0, { recordAdded: false }).item;
    const next = mappedItem('1', {
      stage: 'rolling-out',
      title: 'Renamed',
      sourceStatus: 'Rolling out',
      dates: { previewStart: monthDate(2026, 11)!, gaDate: monthDate(2027, 3)! },
    });
    const r = mergeItem(first, next, T1, { recordAdded: true });
    expect(r.changed).toBe(true);
    expect(r.item.firstSeen).toBe(T0);
    expect(r.item.lastModified).toBe(T1);
    expect(r.item.history.map((h) => h.field)).toEqual(['stage', 'title', 'sourceStatus', 'dates.gaDate']);
    expect(r.changes.map((c) => [c.type, c.field])).toEqual([
      ['stage', 'stage'],
      ['title', 'title'],
      ['date', 'dates.gaDate'],
    ]);
    expect(r.changes[0]).toMatchObject({ from: 'public-preview', to: 'rolling-out', title: 'Renamed' });
  });

  it('treats a family change as a partition move', () => {
    const first = mergeItem(undefined, mappedItem('1'), T0, { recordAdded: false }).item;
    const r = mergeItem(first, mappedItem('1', { productFamily: 'Security' }), T1, { recordAdded: true });
    expect(r.previousFamily).toBe('Microsoft 365');
  });

  it('keeps an AI suggestion when the rules still have nothing better', () => {
    const first = mergeItem(undefined, mappedItem('1'), T0, { recordAdded: false }).item;
    first.howToAccess = { method: 'signup-form', steps: ['x'], links: [], confidence: 'ai-suggested' };
    const r = mergeItem(first, mappedItem('1'), T1, { recordAdded: true });
    expect(r.changed).toBe(false);
    expect(r.item.howToAccess.confidence).toBe('ai-suggested');
  });

  it('restores a removed item and clears removedAt', () => {
    const first = mergeItem(undefined, mappedItem('1'), T0, { recordAdded: false }).item;
    const removed = markRemoved(first, T0).item;
    expect(removed.removedAt).toBe(T0);
    const r = mergeItem(removed, mappedItem('1'), T1, { recordAdded: true });
    expect(r.item.removedAt).toBeUndefined();
    expect(r.changes.map((c) => c.type)).toEqual(['restored']);
  });
});

describe('runIngestion', () => {
  function setup(adapters: SourceAdapter[], clock: { now: Date }) {
    const store = new MemoryStore();
    const opts: IngestOptions = {
      adapters,
      store,
      snapshots: new FileSnapshotStore(),
      http: noNetwork,
      logger: silentLogger,
      now: () => clock.now,
    };
    return { store, opts };
  }

  it('runs a source at the next 6-hourly run even when it starts a little earlier than last time', async () => {
    const clock = { now: new Date('2026-12-01T00:07:29Z') };
    const adapter = fakeAdapter('learn', { items: [mappedItem('1')] });
    const { opts } = setup([adapter as SourceAdapter], clock);
    await runIngestion(opts);
    clock.now = new Date('2026-12-01T06:07:05Z'); // 24 seconds short of 6 hours
    expect((await runIngestion(opts))[0]).toMatchObject({ status: 'ok' });
    expect(adapter.calls).toHaveLength(2);
  });

  it('loads, then updates incrementally, recording changes and skipping within 6 hours', async () => {
    const clock = { now: new Date(T0) };
    const holder = { items: [mappedItem('1'), mappedItem('2')] };
    const adapter = fakeAdapter('m365', holder);
    const { store, opts } = setup([adapter as SourceAdapter], clock);

    const [first] = await runIngestion(opts);
    expect(first).toMatchObject({ status: 'ok', full: true, fetched: 2, written: 2, changes: 0 });
    expect(adapter.calls[0]).toEqual({});

    // Within 6 hours: skipped without calling the source.
    clock.now = new Date('2026-12-01T05:00:00Z');
    expect((await runIngestion(opts))[0]).toMatchObject({ status: 'skipped' });
    expect(adapter.calls).toHaveLength(1);
    // Still too soon 5 h 45 min later; the 10 minutes of slack start at 5 h 50 min.
    clock.now = new Date('2026-12-01T05:45:00Z');
    expect((await runIngestion(opts))[0]).toMatchObject({ status: 'skipped' });

    // Later: incremental fetch since the last success (minus 1 h overlap).
    clock.now = new Date('2026-12-01T07:00:00Z');
    holder.items = [mappedItem('2', { stage: 'rolling-out' }), mappedItem('3')];
    const [third] = await runIngestion(opts);
    expect(adapter.calls[1]?.since?.toISOString()).toBe('2026-11-30T23:00:00.000Z');
    expect(third).toMatchObject({ status: 'ok', full: false, written: 2, changes: 2, removed: 0 });

    const changes = await store.listChanges({});
    expect(changes.map((c) => c.type).sort()).toEqual(['added', 'stage']);
    expect((await store.loadSummaries()).map((s) => s.id)).toHaveLength(3);
  });

  it('marks items missing from a full fetch as removed, but not when the fetch looks broken', async () => {
    const clock = { now: new Date(T0) };
    const holder = { items: ['1', '2', '3', '4'].map((id) => mappedItem(id)), full: true };
    const { store, opts } = setup(
      [fakeAdapter('m365', holder, { incremental: false }) as SourceAdapter],
      clock,
    );
    await runIngestion(opts);

    holder.items = holder.items.slice(0, 3);
    clock.now = new Date('2026-12-02T00:00:00Z');
    expect((await runIngestion(opts))[0]).toMatchObject({ removed: 1 });
    expect(await store.loadSummaries()).toHaveLength(3);

    holder.items = holder.items.slice(0, 1); // 1 of 3: a glitch, not 2 removals
    clock.now = new Date('2026-12-03T00:00:00Z');
    expect((await runIngestion(opts))[0]).toMatchObject({ removed: 0 });
    expect(await store.loadSummaries()).toHaveLength(3);
  });

  it('keeps going when one source fails, and records the error', async () => {
    const clock = { now: new Date(T0) };
    const { store, opts } = setup(
      [
        fakeAdapter('m365', { items: [] }, { fail: true }) as SourceAdapter,
        fakeAdapter('azure', {
          items: [mappedItem('a', { source: 'azure', productFamily: 'Azure' })],
        }) as SourceAdapter,
      ],
      clock,
    );
    const results = await runIngestion(opts);
    expect(results.map((r) => r.status)).toEqual(['failed', 'ok']);
    expect((await store.getSourceState('m365'))?.lastError).toBe('source down');
    expect((await store.getSourceState('azure'))?.lastSuccess).toBe(T0);
  });

  it('runs rule enrichment before merging and the AI pass only on written items', async () => {
    const clock = { now: new Date(T0) };
    const seen: number[] = [];
    const { opts } = setup([fakeAdapter('m365', { items: [mappedItem('1')] }) as SourceAdapter], clock);
    opts.enrich = {
      rules: async (items) => items.map((i) => ({ ...i, tags: ['enriched'] })),
      ai: async (items) => (seen.push(items.length), items),
    };
    await runIngestion(opts);
    clock.now = new Date('2026-12-02T00:00:00Z');
    await runIngestion(opts); // unchanged → nothing written → AI sees nothing
    expect(seen).toEqual([1, 0]);
    expect((await opts.store.getItem(mappedItem('1').id))?.tags).toEqual(['enriched']);
  });

  it('persists to a file and loads it back', async () => {
    const { mkdtempSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const file = join(mkdtempSync(join(tmpdir(), 'radar-')), 'store.json');
    const store = new MemoryStore(file);
    await store.init();
    await store.saveItems([mergeItem(undefined, mappedItem('1'), T0, { recordAdded: false }).item]);
    await store.flush();
    const again = new MemoryStore(file);
    await again.init();
    expect(await again.loadSummaries()).toHaveLength(1);
  });
});

describe('snapshotPath', () => {
  it('builds a dated path without colons', () => {
    expect(snapshotPath('azure', '2026-12-05T12:30:00.123Z', false)).toBe(
      'azure/2026/12/05/2026-12-05T12-30-00Z-incremental.json',
    );
  });
});
