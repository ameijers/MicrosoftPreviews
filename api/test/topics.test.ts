// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import { termsOf, wordList, type ItemSummary, type RelationsGraph } from '@radar/shared';
import { createApiService } from '../src/http-api/service.js';
import { FileRelationsStore } from '../src/relations/store.js';
import {
  buildTopics,
  communities,
  louvain,
  nameTopic,
  TOPICS_VERSION,
  type Network,
} from '../src/relations/topics.js';
import { MemoryStore } from '../src/storage/memoryStore.js';

const NOW = new Date('2026-12-07T00:00:00Z');

function summary(id: string, title: string, over: Partial<ItemSummary> = {}): ItemSummary {
  return {
    id: id.padStart(16, '0'),
    source: 'azure',
    sourceUrl: `https://example.test/${id}`,
    kind: 'roadmap',
    title,
    productFamily: 'Azure',
    products: [],
    stage: 'public-preview',
    dates: { previewStart: { value: '2026-05-01', precision: 'month', label: 'May 2026' } },
    tags: [],
    accessMethod: 'unknown',
    publishedAt: '2026-05-01T00:00:00Z',
    lastModified: '2026-05-01T00:00:00Z',
    ...over,
  };
}

/** Two dense groups of `n`, joined by one weak link. */
function twoCliques(n: number): Network {
  const net: Network = Array.from({ length: n * 2 }, () => new Map());
  const link = (a: number, b: number, w: number) => {
    net[a]!.set(b, w);
    net[b]!.set(a, w);
  };
  for (let g = 0; g < 2; g++)
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) link(g * n + i, g * n + j, 1);
  link(0, n, 0.05);
  return net;
}

describe('words', () => {
  it('drops stop words and plain numbers', () => {
    expect(wordList('Public preview: support for PHP 8.3 in Azure App Service')).toEqual([
      'php',
      'azure',
      'app',
      'service',
    ]);
  });

  it('pairs neighbouring words, not across punctuation', () => {
    const t = termsOf('Purview compliance portal: Insider Risk Management');
    expect(t.has('insider risk')).toBe(true);
    expect(t.has('risk management')).toBe(true);
    expect(t.has('portal insider')).toBe(false);
  });
});

describe('louvain', () => {
  it('finds two groups joined by a weak link', () => {
    const labels = louvain(twoCliques(5));
    expect(new Set(labels.slice(0, 5)).size).toBe(1);
    expect(new Set(labels.slice(5)).size).toBe(1);
    expect(labels[0]).not.toBe(labels[5]);
  });

  it('is deterministic', () => {
    expect(louvain(twoCliques(6))).toEqual(louvain(twoCliques(6)));
  });

  it('splits groups larger than the maximum', () => {
    // One big group of 12 made of three tight groups of 4 with medium links between them.
    const net: Network = Array.from({ length: 12 }, () => new Map());
    const link = (a: number, b: number, w: number) => {
      net[a]!.set(b, w);
      net[b]!.set(a, w);
    };
    for (let a = 0; a < 12; a++)
      for (let b = a + 1; b < 12; b++) link(a, b, Math.floor(a / 4) === Math.floor(b / 4) ? 1 : 0.3);
    const parts = communities(net, 5);
    expect(parts.every((p) => p.length <= 5)).toBe(true);
    expect(parts.flat().sort((a, b) => a - b)).toEqual([...Array(12).keys()]);
  });
});

describe('nameTopic', () => {
  it('names a group by its product and the words that set it apart', () => {
    const members = [
      summary('1', 'Immutable vaults for Azure Backup', { products: ['Azure Backup'] }),
      summary('2', 'Azure Backup: immutable vaults in more regions', { products: ['Azure Backup'] }),
      summary('3', 'Soft delete and immutable vaults', { products: ['Azure Backup'] }),
    ];
    const others = Array.from({ length: 40 }, (_, k) => summary(`o${k}`, `Something else number ${k}`));
    const df = new Map<string, number>();
    for (const s of [...members, ...others])
      for (const t of termsOf(s.title)) df.set(t, (df.get(t) ?? 0) + 1);
    const name = nameTopic(members, df, members.length + others.length);
    expect(name.products).toEqual(['Azure Backup']);
    expect(name.label).toBe('Azure Backup · immutable vaults');
    // "azure" and "backup" are said by the product already.
    expect(name.terms).not.toContain('azure');
  });
});

describe('buildTopics', () => {
  // Two subjects of 5 features each; vectors point one way or the other.
  const items = [
    ...Array.from({ length: 5 }, (_, k) =>
      summary(`a${k}`, `Passkeys sign-in step ${k}`, { products: ['Entra ID'], productFamily: 'Security' }),
    ),
    ...Array.from({ length: 5 }, (_, k) =>
      summary(`b${k}`, `Cosmos DB vector search part ${k}`, { products: ['Azure Cosmos DB'] }),
    ),
  ];
  const ids = items.map((i) => i.id);
  const vec = (k: number) => {
    const v = new Float32Array(4);
    v[k < 5 ? 0 : 1] = 1;
    v[2] = 0.1 * (k % 5);
    const n = Math.hypot(...v);
    return v.map((x) => x / n);
  };
  const graph: RelationsGraph = {
    model: 'test',
    generatedAt: NOW.toISOString(),
    ids,
    positions: ids.flatMap(() => [0, 0, 0]),
    // Each item's neighbours: the others in its group, 90% alike.
    neighbors: ids.map((_, i) =>
      ids.flatMap((_, j) => (j !== i && Math.floor(j / 5) === Math.floor(i / 5) ? [j, 900] : [])),
    ),
  };
  const vector = (id: string) => vec(ids.indexOf(id));

  it('groups features that read alike and names them', () => {
    const file = buildTopics({ graph, vector, summaries: items, now: NOW });
    expect(file.version).toBe(TOPICS_VERSION);
    expect(file.topics).toHaveLength(2);
    const labels = file.topics.map((t) => t.label).sort();
    expect(labels[0]).toMatch(/^Azure Cosmos DB/);
    expect(labels[1]).toMatch(/^Entra ID · Passkeys/);
    for (const t of file.topics) {
      expect(t.members).toHaveLength(5);
      expect(t.cohesion).toBeGreaterThan(0.9);
      expect(t.id).toMatch(/^t[0-9a-f]{11}$/);
    }
  });

  it('leaves out features outside the years the app shows', () => {
    const old = items.map((i) =>
      i.id.endsWith('a0') || i.id.endsWith('a1') || i.id.endsWith('a2')
        ? {
            ...i,
            dates: { previewStart: { value: '2020-03-01', precision: 'month' as const, label: 'Mar 2020' } },
          }
        : i,
    );
    const file = buildTopics({ graph, vector, summaries: old, now: NOW });
    // The passkeys group drops to 2 members: too small to be a topic.
    expect(file.topics).toHaveLength(1);
    expect(file.topics[0]!.label).toMatch(/Cosmos DB/);
  });

  it('keeps a topic id while most of its members stay', () => {
    const first = buildTopics({ graph, vector, summaries: items, now: NOW });
    // One member changes its title: same members, new name, same id.
    const changed = items.map((i) => (i.id === ids[0] ? { ...i, title: 'Passkeys sign-in, renamed' } : i));
    const again = buildTopics({ graph, vector, summaries: changed, now: NOW, previous: first });
    expect(again.topics.map((t) => t.id).sort()).toEqual(first.topics.map((t) => t.id).sort());
  });

  it('is served by GET /api/topics, without members that are no longer listed', async () => {
    const store = new MemoryStore();
    const relations = new FileRelationsStore();
    const api = createApiService(store, { relations, cacheTtlMs: 0, now: () => NOW });
    expect((await api.topics()).body).toMatchObject({ available: false, topics: [] });
    await relations.saveTopics(buildTopics({ graph, vector, summaries: items, now: NOW }));
    const res = await createApiService(store, { relations, cacheTtlMs: 0, now: () => NOW }).topics();
    // The store is empty, so no member is listed and no topic is left.
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ available: true, topics: [] });
  });
});
