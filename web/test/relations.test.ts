import { describe, expect, it } from 'vitest';
import type { ItemSummary, RelationsGraph, ResourceLink } from '@radar/shared';
import { buildGraph, contentId, familyId, hopsFrom } from '../src/relations';

const TODAY = '2026-12-06';

function item(id: string, over: Partial<ItemSummary> = {}): ItemSummary {
  return {
    id: id.padStart(16, '0'),
    source: 'm365',
    sourceUrl: `https://example.test/${id}`,
    kind: 'roadmap',
    title: `Feature ${id}`,
    productFamily: 'Microsoft 365',
    products: ['Microsoft Teams'],
    stage: 'public-preview',
    dates: { previewStart: { value: '2026-11-01', precision: 'month', label: 'November 2026' } },
    tags: [],
    accessMethod: 'unknown',
    publishedAt: '2026-01-01T00:00:00Z',
    lastModified: '2026-01-01T00:00:00Z',
    ...over,
  };
}

const items = [
  item('1'),
  item('2'),
  item('3', { productFamily: 'Azure' }),
  item('4', { productFamily: 'Azure', dates: {} }),
];
const ids = items.map((i) => i.id);
// 1 ↔ 2 read alike (0.9), 1 ↔ 3 a little (0.68), 3 ↔ 4 not enough (0.5).
const meaning: RelationsGraph = {
  model: 'test',
  generatedAt: '2026-12-01T00:00:00Z',
  ids,
  positions: [0, 0, 0, 10, 0, 0, 0, 10, 0, 0, -10, 0],
  neighbors: [
    [1, 900, 2, 680],
    [0, 900],
    [0, 680, 3, 500],
    [2, 500],
  ],
};
const link: ResourceLink = {
  url: 'https://learn.microsoft.com/a',
  title: 'Get started',
  kind: 'docs',
  origin: 'microsoft',
  site: 'Microsoft Learn',
  provider: 'learn',
  score: 0.8,
};

describe('relations graph', () => {
  it('puts families on an orbit, features around them, and links features that read alike', () => {
    const g = buildGraph({ items, graph: meaning, today: TODAY });
    expect(g.nodes.filter((n) => n.kind === 'family').map((n) => n.label)).toEqual([
      'Azure',
      'Microsoft 365',
    ]);
    expect(g.shown).toBe(4);
    const similar = g.edges.filter((e) => e.kind === 'similar');
    expect(similar).toHaveLength(1);
    expect(similar[0]!.score).toBe(0.9);
    expect(g.edges.filter((e) => e.kind === 'belongs')).toHaveLength(4);
    // A feature sits nearer its own family than the other one.
    const at = (id: string) => g.nodes[g.index.get(id)!]!.pos;
    const d = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
    expect(d(at(ids[0]!), at(familyId('Microsoft 365')))).toBeLessThan(d(at(ids[0]!), at(familyId('Azure'))));
  });

  it('caps the features drawn, always keeps the focus with its neighbours, and adds its links', () => {
    const g = buildGraph({
      items,
      graph: meaning,
      today: TODAY,
      max: 1,
      focus: ids[0]!,
      content: { feature: ids[0]!, links: [link] },
    });
    // The focus, plus its neighbours at 0.65 or more: 2 (0.9) and 3 (0.68).
    expect(
      g.nodes
        .filter((n) => n.kind === 'feature')
        .map((n) => n.id)
        .sort(),
    ).toEqual([ids[0], ids[1], ids[2]]);
    expect(g.total).toBe(4);
    const c = g.index.get(contentId(link.url))!;
    expect(g.nodes[c]).toMatchObject({ kind: 'content', parent: ids[0], label: 'Get started' });
    const focusSimilar = g.adj[g.index.get(ids[0]!)!]!.filter((a) => a.kind === 'similar');
    expect(focusSimilar.map((a) => a.score).sort()).toEqual([0.68, 0.9]);
  });

  it('keeps a feature in place when the focus pins other features', () => {
    const plain = buildGraph({ items, graph: meaning, today: TODAY });
    const pinned = buildGraph({ items, graph: meaning, today: TODAY, max: 1, focus: ids[0]! });
    const pos = (g: typeof plain) => g.nodes[g.index.get(ids[0]!)!]!.pos;
    expect(pos(pinned)).toEqual(pos(plain));
  });

  it('counts hops from the focus', () => {
    const g = buildGraph({ items, graph: meaning, today: TODAY });
    const focus = g.index.get(ids[0]!)!;
    const one = hopsFrom(g.adj, focus, 1);
    expect([...one.keys()].map((i) => g.nodes[i]!.id).sort()).toEqual(
      [ids[0], ids[1], familyId('Microsoft 365')].sort(),
    );
    // Without a focus pin, 1 ↔ 3 (0.68) is below the edge cut-off, so the Azure side is unreachable.
    expect(hopsFrom(g.adj, focus, 99).size).toBe(3);
  });

  it('spreads the layout out with spacing, keeping its shape', () => {
    const one = buildGraph({ items, graph: meaning, today: TODAY });
    const two = buildGraph({ items, graph: meaning, today: TODAY, spacing: 2 });
    for (const n of one.nodes) {
      const m = two.nodes[two.index.get(n.id)!]!;
      n.pos.forEach((v, d) => expect(m.pos[d]).toBeCloseTo(v * 2, 6));
    }
  });
});
