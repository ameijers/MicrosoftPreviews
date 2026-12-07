// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import { monthDate, type ItemSummary, type RelationsGraph } from '@radar/shared';
import { buildMapModel, buildTerrain, heightAt, neighborsOf, principalAxes, STAGE_LIFT } from '../src/map';

function item(id: string, overrides: Partial<ItemSummary> = {}): ItemSummary {
  return {
    id,
    source: 'm365',
    sourceUrl: `https://example.test/${id}`,
    kind: 'roadmap',
    title: `Item ${id}`,
    productFamily: 'Microsoft 365',
    products: ['Microsoft Teams'],
    stage: 'public-preview',
    dates: { previewStart: monthDate(2027, 2)! },
    tags: [],
    accessMethod: 'unknown',
    publishedAt: '2026-01-01T00:00:00Z',
    lastModified: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

// Spread mostly along x, a little along z, hardly along y.
const graph: RelationsGraph = {
  model: 'test',
  generatedAt: '2026-12-01T00:00:00Z',
  ids: ['a', 'b', 'c', 'gone'],
  positions: [-40, 0, 0, -36, 1, 4, 60, -1, -8, 9, 0, 2],
  // a ↔ b very similar, a → c weak, a → gone (not shown)
  neighbors: [
    [1, 900, 3, 880, 2, 400],
    [0, 900],
    [0, 400],
    [0, 880],
  ],
};

const items = [
  item('a', { products: ['Microsoft Teams', 'Microsoft Loop'] }),
  item('b', { stage: 'ga' }),
  item('c', { productFamily: 'Security', products: ['Microsoft Purview'], stage: 'planned' }),
  item('new'),
];

describe('principalAxes', () => {
  it('finds the direction of most spread first', () => {
    const [first] = principalAxes([
      [-10, 0, 1],
      [10, 0, -1],
      [-9, 0.5, 0],
      [9, -0.5, 0],
    ]);
    expect(Math.abs(first![0])).toBeGreaterThan(0.99);
  });
});

describe('terrain', () => {
  it('rises where items gather', () => {
    const t = buildTerrain([
      { x: 0, z: 0 },
      { x: 2, z: 1 },
      { x: -1, z: 2 },
    ]);
    expect(heightAt(t, 0, 0)).toBeGreaterThan(heightAt(t, 100, 100) + 10);
  });
});

describe('buildMapModel', () => {
  it('lays items on the plane, keeps similar ones close, and lifts pins by stage', () => {
    const m = buildMapModel(items, graph, 'meaning');
    expect(m.points.map((p) => p.item.id)).toEqual(['a', 'b', 'c']);
    expect(m.missing).toBe(1);
    const [a, b, c] = m.points;
    const d = (p: typeof a, q: typeof a) => Math.hypot(p!.x - q!.x, p!.z - q!.z);
    expect(d(a, b)).toBeLessThan(d(a, c) / 3);
    for (const p of m.points) {
      expect(p.base).toBeCloseTo(heightAt(m.terrain, p.x, p.z), 5);
      expect(p.y - p.base).toBeGreaterThan(STAGE_LIFT[p.item.stage] - 3.01);
    }
    // GA stands taller than planned.
    expect(b!.y - b!.base).toBeGreaterThan(c!.y - c!.base);
  });

  it('builds product and family anchors and product links', () => {
    const m = buildMapModel(items, graph, 'meaning');
    const teams = m.products.find((p) => p.key === 'Microsoft 365::Microsoft Teams')!;
    expect(teams.count).toBe(2);
    expect(teams.x).toBeCloseTo((m.points[0]!.x + m.points[1]!.x) / 2, 5);
    expect(m.families.map((f) => f.key)).toEqual(['Microsoft 365', 'Security']);
    expect(m.productLinks).toEqual([
      { a: 'Microsoft 365::Microsoft Loop', b: 'Microsoft 365::Microsoft Teams', weight: 1 },
    ]);
  });

  it('lists only shown neighbours above the threshold', () => {
    const m = buildMapModel(items, graph, 'meaning');
    expect(neighborsOf(m, graph, 0, 0.5)).toEqual([[1, 0.9]]);
    expect(neighborsOf(m, graph, 0, 0.3).map(([i]) => i)).toEqual([1, 2]);
  });

  it('separates families into islands in the galaxies layout', () => {
    const m = buildMapModel(items, graph, 'galaxies');
    const [m365, security] = m.families;
    expect(Math.hypot(m365!.x - security!.x, m365!.z - security!.z)).toBeGreaterThan(100);
    // Items of one product stay close together.
    const [a, b] = m.points;
    expect(Math.hypot(a!.x - b!.x, a!.z - b!.z)).toBeLessThan(15);
  });
});
