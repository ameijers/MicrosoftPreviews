// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import type { FuzzyDate, ItemSummary } from '@radar/shared';
import { byStage, compareQuarters, signed } from '../src/compare';
import { quarterMilestones, quarterOf } from '../src/quarter';
import { parseState, serializeState } from '../src/state';

const TODAY = '2026-12-06';
const NOW = new Date('2026-12-06T12:00:00Z');
const day = (value: string): FuzzyDate => ({ value, precision: 'day', label: value });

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
    dates: {},
    tags: [],
    accessMethod: 'unknown',
    publishedAt: '2026-01-01T00:00:00Z',
    lastModified: '2026-01-01T00:00:00Z',
    ...over,
  };
}

const items = [
  // Preview in Q4 2025, GA in Q4 2026: moved forward.
  item('1', { dates: { previewStart: day('2025-10-08'), gaDate: day('2026-11-04') } }),
  // GA in Q4 2025, retiring in Q4 2026: also forward.
  item('2', {
    productFamily: 'Azure',
    dates: { gaDate: day('2025-11-01'), retirementDate: day('2026-12-31') },
  }),
  // Only in Q4 2026.
  item('3', { productFamily: 'Azure', dates: { previewStart: day('2026-10-21') } }),
  item('4', { productFamily: 'Azure', dates: { gaDate: day('2026-10-02') } }),
  // Elsewhere.
  item('5', { dates: { gaDate: day('2026-02-01') } }),
];

const A = quarterMilestones(items, quarterOf('2025-10-01'), TODAY);
const B = quarterMilestones(items, quarterOf('2026-10-01'), TODAY);

describe('compare quarters', () => {
  it('counts each milestone type in both quarters', () => {
    const c = compareQuarters(A, B);
    expect(c.tiles.map((t) => [t.stage, t.a, t.b])).toEqual([
      ['private-preview', 0, 0],
      ['public-preview', 1, 1],
      ['rolling-out', 0, 0],
      ['ga', 1, 2],
      ['retiring', 0, 1],
    ]);
    expect([signed(2), signed(-3), signed(0)]).toEqual(['+2', '−3', '±0']);
  });

  it('finds features in both quarters and how they moved forward, earlier quarter first', () => {
    const c = compareQuarters(A, B);
    expect([...c.both].map((id) => id.slice(-1)).sort()).toEqual(['1', '2']);
    expect(c.journeys.map((j) => [j.item.id.slice(-1), j.from.stage, j.to.stage])).toEqual([
      ['1', 'public-preview', 'ga'],
      ['2', 'ga', 'retiring'],
    ]);
    // Swapped (A later than B): still reads from the earlier quarter.
    const swapped = compareQuarters(B, A, false);
    expect(swapped.journeys.map((j) => j.to.stage)).toEqual(['ga', 'retiring']);
  });

  it('counts per family in the design’s order, and groups a column by type then date', () => {
    expect(compareQuarters(A, B).families).toEqual([
      { family: 'Azure', a: 1, b: 3 },
      { family: 'Microsoft 365', a: 1, b: 1 },
    ]);
    expect(byStage(B).map((g) => [g.stage, g.items.map((m) => m.item.id.slice(-1))])).toEqual([
      ['public-preview', ['3']],
      ['ga', ['4', '1']],
      ['retiring', ['2']],
    ]);
  });

  it('defaults to the same quarter a year earlier against this one, and keeps others in the URL', () => {
    const s = parseState('', NOW);
    expect([s.qa, s.qb]).toEqual(['2025-10-01', '2026-10-01']);
    expect(serializeState(s, NOW)).toBe('');
    const t = parseState('?qa=2026-Q3&qb=2027-Q1', NOW);
    expect([t.qa, t.qb]).toEqual(['2026-07-01', '2027-01-01']);
    expect(serializeState(t, NOW)).toBe('?qa=2026-Q3&qb=2027-Q1');
  });
});
