// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import type { ItemSummary, RelationsGraph, Topic } from '@radar/shared';
import { BOX, LINK_MIN, neighbourhoodOf, shortName, wrapLabel } from '../src/neighbourhood';
import { parseState, serializeState } from '../src/state';
import { sortTopics, topicMatches, topicStats } from '../src/topics';

const TODAY = '2026-12-07';
const NOW = new Date(`${TODAY}T12:00:00Z`);

function item(id: string, over: Partial<ItemSummary> = {}): ItemSummary {
  return {
    id: id.padStart(16, '0'),
    source: 'm365',
    sourceUrl: `https://example.test/${id}`,
    kind: 'roadmap',
    title: `Feature ${id}`,
    productFamily: 'Microsoft 365',
    products: [],
    stage: 'public-preview',
    dates: {},
    tags: [],
    accessMethod: 'unknown',
    publishedAt: '2025-01-01T00:00:00Z',
    lastModified: '2025-01-01T00:00:00Z',
    ...over,
  };
}
const day = (value: string) => ({ value, precision: 'day' as const, label: value });

describe('topicStats', () => {
  const a = item('a', { stage: 'public-preview', dates: { previewStart: day('2026-11-01') } });
  const b = item('b', {
    stage: 'public-preview',
    productFamily: 'Security',
    dates: { previewStart: day('2025-06-01'), gaDate: day('2027-01-15') },
  });
  const c = item('c', {
    stage: 'ga',
    dates: { gaDate: day('2024-03-01') },
    publishedAt: '2026-11-20T00:00:00Z',
  });
  const quiet = item('d', { stage: 'ga', dates: { gaDate: day('2024-02-01') } });
  const topic: Topic = {
    id: 't0123456789a',
    label: 'Passkeys',
    terms: ['passkeys'],
    products: ['Entra ID'],
    members: [a.id, b.id, c.id, quiet.id, item('gone').id],
    cohesion: 0.8,
  };
  const byId = new Map([a, b, c, quiet].map((i) => [i.id, i]));

  it('counts what passes the filters: families, statuses and activity either side of today', () => {
    const s = topicStats(topic, byId, TODAY);
    expect(s.items.map((i) => i.id)).toEqual([a.id, b.id, c.id, quiet.id]);
    expect(s.families).toEqual([
      { family: 'Microsoft 365', count: 3 },
      { family: 'Security', count: 1 },
    ]);
    expect(s.stages).toEqual({ 'public-preview': 2, ga: 2 });
    expect(s.recent).toBe(1); // a's preview, 36 days ago
    expect(s.upcoming).toBe(1); // b's GA, in 39 days
    expect(s.fresh).toBe(1); // c, published 17 days ago
    expect(s.active).toBe(3);
    expect(s.perQuarter.reduce((x, y) => x + y, 0)).toBe(5);
    expect(s.perQuarter[0]).toBe(2); // 2024 Q1: c's and d's GA
  });

  it('sorts by activity, size or name, and matches a search on name, terms, products and families', () => {
    const one = topicStats(topic, byId, TODAY);
    const small = topicStats({ ...topic, id: 't1', label: 'Another', members: [quiet.id] }, byId, TODAY);
    expect(sortTopics([small, one], 'active')[0]).toBe(one);
    expect(sortTopics([one, small], 'name')[0]).toBe(small);
    expect(topicMatches(one, 'entra')).toBe(true);
    expect(topicMatches(one, 'security passkeys')).toBe(true);
    expect(topicMatches(one, 'cosmos')).toBe(false);
  });
});

describe('neighbourhoodOf', () => {
  // f is like n1…n3; n1 is also like x (outer ring); n3 is just under the cut-off.
  const f = item('f');
  const n1 = item('n1');
  const n2 = item('n2');
  const n3 = item('n3');
  const x = item('x');
  const ids = [f.id, n1.id, n2.id, n3.id, x.id];
  const graph: RelationsGraph = {
    model: 'test',
    generatedAt: NOW.toISOString(),
    ids,
    positions: [],
    neighbors: [
      [1, 950, 2, 700, 3, Math.round((LINK_MIN - 0.01) * 1000)],
      [0, 950, 4, 800, 2, 720],
      [0, 700],
      [0, 590],
      [1, 800],
    ],
  };
  const at = new Map(ids.map((id, i) => [id, i]));
  const byId = new Map([f, n1, n2, n3, x].map((i) => [i.id, i]));

  it('puts the focus in the middle, closer neighbours nearer, and theirs on an outer ring', () => {
    const hood = neighbourhoodOf(graph, at, f, byId);
    const pos = new Map(hood.nodes.map((n) => [n.id, n]));
    expect(pos.get(f.id)).toMatchObject({ ring: 0, x: BOX.w / 2, y: BOX.h / 2 });
    expect(pos.get(n1.id)?.ring).toBe(1);
    expect(pos.get(n2.id)?.ring).toBe(1);
    expect(pos.has(n3.id)).toBe(false); // under the cut-off
    expect(pos.get(x.id)).toMatchObject({ ring: 2, parent: n1.id });
    const dist = (id: string) => Math.hypot(pos.get(id)!.x - BOX.w / 2, (pos.get(id)!.y - BOX.h / 2) * 1.45);
    expect(dist(n1.id)).toBeLessThan(dist(n2.id));
    // Focus links, the link between two neighbours that are alike, and the outer link.
    expect(hood.links).toContainEqual({ a: n1.id, b: n2.id, score: 0.72 });
    expect(hood.links).toContainEqual({ a: n1.id, b: x.id, score: 0.8 });
    for (const n of hood.nodes) {
      expect(n.x).toBeGreaterThan(0);
      expect(n.x).toBeLessThan(BOX.w);
      expect(n.y).toBeGreaterThan(0);
      expect(n.y).toBeLessThan(BOX.h);
    }
  });

  it('wraps long names onto a second line, between words, and ends what still does not fit with …', () => {
    expect(wrapLabel('Short name', 20)).toEqual(['Short name']);
    expect(wrapLabel('Passkeys for Entra ID', 20)).toEqual(['Passkeys for Entra', 'ID']);
    expect(wrapLabel('Passkeys for Microsoft Entra ID sign-in', 20)).toEqual([
      'Passkeys for',
      'Microsoft Entra ID…',
    ]);
    for (const l of wrapLabel('A very long feature name that goes on and on and on', 18))
      expect(l.length).toBeLessThanOrEqual(18);
  });

  it('leaves out a "Product:" prefix only when it repeats the product or family', () => {
    const purview = { products: ['Microsoft Purview'], productFamily: 'Security' };
    expect(
      shortName({ ...purview, title: 'Microsoft Purview compliance portal: eDiscovery hold reports' }),
    ).toBe('eDiscovery hold reports');
    expect(shortName({ ...purview, title: 'Microsoft Purview: eDiscovery - review set limit' })).toBe(
      'eDiscovery - review set limit',
    );
    // Not the product: kept.
    expect(shortName({ ...purview, title: 'Retirement notice: legacy eDiscovery' })).toBe(
      'Retirement notice: legacy eDiscovery',
    );
    // Too little left after the colon: kept.
    expect(shortName({ ...purview, title: 'Microsoft Purview: DLP' })).toBe('Microsoft Purview: DLP');
  });

  it('leaves out features filtered away', () => {
    const only = new Map([f, n2].map((i) => [i.id, i]));
    expect(neighbourhoodOf(graph, at, f, only).nodes.map((n) => n.id)).toEqual([f.id, n2.id]);
  });
});

describe('topic and map in the URL', () => {
  it('round-trips, and ignores values that are not ours', () => {
    const s = parseState('?topic=t0123456789a&map=3d', NOW);
    expect(s.topic).toBe('t0123456789a');
    expect(s.map).toBe('3d');
    expect(serializeState(s, NOW)).toBe('?topic=t0123456789a&map=3d');
    const bad = parseState('?topic=<script>&map=4d', NOW);
    expect(bad.topic).toBeUndefined();
    expect(bad.map).toBeUndefined();
  });
});
