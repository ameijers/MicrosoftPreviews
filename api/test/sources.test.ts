// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import { SOURCES, toSummary, type SourceId } from '@radar/shared';
import { SOURCE_ENDPOINTS } from '../src/adapters/catalog.js';
import { mergeItem } from '../src/ingest/merge.js';
import { createApiService, describeSources } from '../src/http-api/service.js';
import { MemoryStore } from '../src/storage/memoryStore.js';
import { mappedItem } from './helpers.js';

const T0 = '2026-12-01T00:00:00.000Z';
const ingestion = { enabled: ['m365', 'azure'] as SourceId[], intervalHours: 6, fullSyncDays: 7 };

describe('describeSources', () => {
  it('lists every known source, enabled ones first in ingestion order, with counts and state', () => {
    const items = [mappedItem('1'), mappedItem('2'), mappedItem('a', { source: 'azure' })].map((m) =>
      toSummary(mergeItem(undefined, m, T0, { recordAdded: false }).item),
    );
    const r = describeSources(
      [
        { id: 'azure', lastAttempt: T0, lastError: 'HTTP 503' },
        { id: 'm365', lastAttempt: T0, lastSuccess: T0, lastFull: T0 },
      ],
      items,
      ingestion,
    );
    expect(r.sources.map((s) => s.id)).toEqual([
      'm365',
      'azure',
      ...Object.keys(SOURCES).filter((id) => id !== 'm365' && id !== 'azure'),
    ]);
    expect(r.sources[0]).toMatchObject({
      enabled: true,
      incremental: true,
      itemCount: 2,
      lastSuccess: T0,
      method: 'json-api',
    });
    expect(r.sources[1]).toMatchObject({ itemCount: 1, lastError: 'HTTP 503' });
    expect(r.sources[1]!.lastSuccess).toBeUndefined();
    const mc = r.sources.find((s) => s.id === 'message-center')!;
    expect(mc).toMatchObject({ enabled: false, itemCount: 0, method: 'graph-api' });
    expect(r).toMatchObject({ intervalHours: 6, fullSyncDays: 7 });
  });

  it('has a description and at least one https address for every source', () => {
    for (const id of Object.keys(SOURCES) as SourceId[]) {
      expect(SOURCES[id].description.length).toBeGreaterThan(20);
      expect(SOURCE_ENDPOINTS[id].length).toBeGreaterThan(0);
      for (const e of SOURCE_ENDPOINTS[id]) expect(e.url).toMatch(/^https:\/\//);
    }
    expect(SOURCE_ENDPOINTS.learn.map((e) => e.label)).toContain('Microsoft Intune (in development)');
  });
});

describe('GET /api/sources', () => {
  it('never exposes the source marker', async () => {
    const store = new MemoryStore();
    await store.setSourceState({ id: 'm365', lastSuccess: T0, marker: { page: 'x' } });
    const res = await createApiService(store, { ingestion }).sources();
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain('marker');
  });
});
