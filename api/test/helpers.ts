// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { monthDate, type MappedItem, type SourceId } from '@radar/shared';
import type { Logger, SourceAdapter } from '../src/adapters/types.js';
import { createHttpClient } from '../src/http/httpClient.js';
import { unknownAccess } from '../src/adapters/types.js';
import { itemId } from '../src/util/id.js';

export const silentLogger: Logger = { info: () => {}, warn: () => {}, error: () => {} };

/** An HTTP client that fails if anything tries to use the network. */
export const noNetwork = createHttpClient({
  fetchImpl: async () => {
    throw new Error('network not allowed in tests');
  },
  retries: 0,
});

export function mappedItem(sourceId: string, overrides: Partial<MappedItem> = {}): MappedItem {
  const source: SourceId = overrides.source ?? 'm365';
  return {
    id: itemId(source, sourceId),
    source,
    sourceId,
    sourceUrl: `https://example.test/${sourceId}`,
    sourceStatus: 'In development',
    kind: 'roadmap',
    title: `Item ${sourceId}`,
    summary: 'Summary',
    descriptionHtml: '<p>Summary</p>',
    productFamily: 'Microsoft 365',
    products: ['Microsoft Teams'],
    stage: 'public-preview',
    dates: { previewStart: monthDate(2026, 11)!, gaDate: monthDate(2027, 2)! },
    howToAccess: unknownAccess(),
    tags: [],
    publishedAt: '2026-11-01T00:00:00.000Z',
    ...overrides,
  };
}

/** An adapter whose fetch returns whatever `items` holds at the time of the call. */
export function fakeAdapter(
  id: SourceId,
  holder: { items: MappedItem[]; full?: boolean },
  opts: { incremental?: boolean; fail?: boolean } = {},
): SourceAdapter<MappedItem[]> & { calls: { since?: Date }[] } {
  const calls: { since?: Date }[] = [];
  return {
    id,
    label: `Fake ${id}`,
    incremental: opts.incremental ?? true,
    calls,
    fetch: async (ctx) => {
      calls.push(ctx.since ? { since: ctx.since } : {});
      if (opts.fail) throw new Error('source down');
      return {
        raw: holder.items,
        fetchedAt: new Date().toISOString(),
        full: holder.full ?? !ctx.since,
        requests: 1,
      };
    },
    map: (raw) => raw,
  };
}
