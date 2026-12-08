// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import type { FuzzyDate, ItemSummary, ResourceIndex } from '@radar/shared';
import { countFacets } from '../src/counts';
import { cycle, passes, relTypeOf } from '../src/facets';
import {
  lanesOf,
  lifecycleOf,
  milestonePasses,
  milestonesOf,
  placement,
  quarterMilestones,
  quarterOf,
  todayPercent,
} from '../src/quarter';
import { itemPasses, migrateLegacy, parseState, serializeState, viewOf } from '../src/state';

const NOW = new Date('2026-12-06T12:00:00Z');
const TODAY = '2026-12-06';

const day = (value: string): FuzzyDate => ({ value, precision: 'day', label: value });
const month = (value: string, label: string): FuzzyDate => ({ value, precision: 'month', label });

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

describe('three-state facets', () => {
  it('cycles include → exclude → clear', () => {
    let g = cycle({}, 'ga');
    expect(g).toEqual({ ga: 1 });
    g = cycle(g, 'ga');
    expect(g).toEqual({ ga: -1 });
    expect(cycle(g, 'ga')).toEqual({});
  });

  it('follows the design rules within a group', () => {
    expect(passes({}, 'ga')).toBe(true);
    expect(passes({ ga: -1 }, 'ga')).toBe(false);
    expect(passes({ ga: -1 }, 'retiring')).toBe(true);
    expect(passes({ ga: 1 }, 'retiring')).toBe(false);
    expect(passes({ ga: 1, retiring: -1 }, 'ga')).toBe(true);
    // Families and products share a group: an excluded product beats its included family.
    const g = { 'Microsoft 365': 1, 'Microsoft 365::Microsoft Teams': -1 } as const;
    expect(passes(g, ['Microsoft 365', 'Microsoft 365::Microsoft Teams'])).toBe(false);
    expect(passes(g, ['Microsoft 365', 'Microsoft 365::Microsoft Planner'])).toBe(true);
  });

  it('maps our link kinds onto the design’s content types', () => {
    expect(['docs', 'training', 'article', 'sample', 'code', 'qa'].map((k) => relTypeOf(k as never))).toEqual(
      ['docs', 'docs', 'blog', 'code', 'code', 'community'],
    );
  });
});

describe('URL state', () => {
  it('round-trips filters, quarter and selection', () => {
    const search =
      '?st=ga&st=-retiring&fam=Azure&fam=-Microsoft+365::Microsoft+Teams&rel=-community&ms=1&hide=dev.to&q=agents&quarter=2027-Q1&lanes=status&item=0123456789abcdef';
    const s = parseState(search, NOW);
    expect(s).toMatchObject({
      st: { ga: 1, retiring: -1 },
      fam: { Azure: 1, 'Microsoft 365::Microsoft Teams': -1 },
      rel: { community: -1 },
      ms: true,
      hide: ['dev.to'],
      q: 'agents',
      quarter: '2027-01-01',
      lanes: 'status',
      item: '0123456789abcdef',
    });
    expect(parseState(serializeState(s, NOW), NOW)).toEqual(s);
  });

  it('keeps defaults out of the URL and drops invalid values', () => {
    const s = parseState('?st=bogus&rel=video&quarter=2031-Q1&item=nope&hide=<script>', NOW);
    expect(s).toMatchObject({ st: {}, rel: {}, quarter: '2026-10-01', hide: [] });
    expect(s.item).toBeUndefined();
    expect(serializeState(s, NOW)).toBe('');
  });

  it('knows the views by path', () => {
    expect(viewOf('/')).toBe('quarter');
    expect(viewOf('/timeline/')).toBe('timeline');
    expect(viewOf('/relations')).toBe('relations');
    expect(viewOf('/sources')).toBeUndefined();
  });

  it('turns links from before the redesign into filters and paths', () => {
    expect(migrateLegacy('/', '?sel=Azure,Microsoft 365::Microsoft Teams&stages=ga&view=timeline&q=x')).toBe(
      '/timeline?q=x&fam=Azure&fam=Microsoft+365::Microsoft+Teams&st=ga',
    );
    expect(migrateLegacy('/', '?view=map')).toBe('/relations');
    expect(migrateLegacy('/', '?sources=azure&view=table&sel=')).toBe('/?src=azure');
    expect(migrateLegacy('/', '?fam=Azure')).toBeUndefined();
  });

  it('filters items by status, family or product, and search', () => {
    const teams = item('1');
    const s = parseState('?st=-ga&fam=Microsoft+365', NOW);
    expect(itemPasses(teams, s)).toBe(true);
    expect(itemPasses({ ...teams, stage: 'ga' }, s)).toBe(false);
    expect(itemPasses({ ...teams, stage: 'ga' }, s, 'st')).toBe(true);
    expect(itemPasses(teams, parseState('?q=nothing', NOW))).toBe(false);
    expect(itemPasses(teams, parseState(`?src=${teams.source}`, NOW))).toBe(true);
    expect(itemPasses(teams, parseState('?src=other-source', NOW))).toBe(false);
  });
});

describe('Quarter view', () => {
  const q = quarterOf('2026-10-01');

  it('describes the quarter', () => {
    expect(q).toMatchObject({ label: 'Q4 2026', range: 'Oct 1 – Dec 31, 2026', days: 92 });
    expect(q.months.map((m) => m.label)).toEqual(['Oct 2026', 'Nov 2026', 'Dec 2026']);
    expect(q.months[1]!.col).toBe('32 / span 30');
    expect(todayPercent(q, TODAY)).toBeCloseTo(((66 + 0.5) / 92) * 100);
    expect(todayPercent(quarterOf('2027-01-01'), TODAY)).toBeUndefined();
  });

  it('turns item dates into milestones, private or public by the item’s stage', () => {
    const a = item('1', {
      stage: 'private-preview',
      dates: { previewStart: day('2026-10-14'), gaDate: month('2027-03-01', 'March 2027') },
    });
    expect(milestonesOf(a).map((m) => [m.stage, m.date.value])).toEqual([
      ['private-preview', '2026-10-14'],
      ['ga', '2027-03-01'],
    ]);
    const ann = item('2', { kind: 'announcement', stage: 'ga', dates: { announced: day('2026-11-02') } });
    expect(milestonesOf(ann).map((m) => m.stage)).toEqual(['ga']);
    expect(milestonesOf(item('3', { stage: 'planned', dates: { announced: day('2026-11-02') } }))).toEqual(
      [],
    );
  });

  it('keeps the milestones in the quarter and marks future ones as planned', () => {
    const ms = quarterMilestones(
      [
        item('1', { dates: { previewStart: day('2026-10-14'), gaDate: day('2026-12-20') } }),
        item('2', { dates: { gaDate: day('2027-01-05') } }),
      ],
      q,
      TODAY,
    );
    expect(ms.map((m) => [m.item.title, m.stage, m.planned])).toEqual([
      ['Feature 1', 'public-preview', false],
      ['Feature 1', 'ga', true],
    ]);
  });

  it('places a pill on its day, or across its month when only the month is known', () => {
    const at = (date: FuzzyDate) => placement({ item: item('1'), stage: 'ga', date, planned: false }, q);
    expect(at(day('2026-10-14'))).toEqual({ start: 14, span: 26 });
    // Late in the quarter: moved left so the pill still fits.
    expect(at(day('2026-12-30'))).toEqual({ start: 67, span: 26 });
    expect(at(month('2026-11-01', 'November 2026'))).toEqual({ start: 32, span: 30 });
    expect(at({ value: '2026-10-01', precision: 'quarter', label: 'Q4 2026' })).toEqual({
      start: 1,
      span: 92,
    });
  });

  it('groups lanes in the design’s order and drops empty ones', () => {
    const ms = quarterMilestones(
      [
        item('1', { productFamily: 'Security', dates: { gaDate: day('2026-10-02') } }),
        item('2', { productFamily: 'Azure', dates: { gaDate: day('2026-11-02') } }),
        item('3', { productFamily: 'Azure', dates: { previewStart: day('2026-10-05') } }),
      ],
      q,
      TODAY,
    );
    expect(lanesOf(ms, 'family').map((l) => [l.label, l.items.length])).toEqual([
      ['Azure', 2],
      ['Security', 1],
    ]);
    expect(lanesOf(ms, 'status').map((l) => l.id)).toEqual(['public-preview', 'ga']);
    // Status filters on the board mean the stage reached at that milestone.
    const gaOnly = parseState('?st=ga', NOW);
    expect(ms.filter((m) => milestonePasses(m, gaOnly)).length).toBe(2);
  });

  it('lists the lifecycle with the current stage and planned ones', () => {
    const steps = lifecycleOf(
      item('1', {
        dates: {
          previewStart: day('2025-05-19'),
          gaDate: day('2026-10-14'),
          retirementDate: day('2028-09-30'),
        },
      }),
      TODAY,
    );
    expect(steps.map((s) => [s.stage, s.now, s.planned])).toEqual([
      ['public-preview', false, false],
      ['ga', true, false],
      ['retiring', false, true],
    ]);
  });
});

describe('cloud filter', () => {
  const gcc = item('1', { clouds: ['Worldwide', 'GCC'] });
  const ww = item('2', { clouds: ['Worldwide'] });
  const azure = item('3', { productFamily: 'Azure' });

  it('round-trips through the URL and drops unknown clouds', () => {
    const s = parseState('?cl=GCC&cl=-none&cl=Mars', NOW);
    expect(s.cl).toEqual({ GCC: 1, none: -1 });
    expect(serializeState(s, NOW)).toBe('?cl=GCC&cl=-none');
  });

  it('includes and excludes, with "none" for features whose source says nothing', () => {
    const pass = (q: string) =>
      [gcc, ww, azure].filter((i) => itemPasses(i, parseState(q, NOW))).map((i) => i.title);
    const [g, w, a] = [gcc.title, ww.title, azure.title];
    expect(pass('?cl=GCC')).toEqual([g]);
    expect(pass('?cl=-none')).toEqual([g, w]);
    expect(pass('?cl=none')).toEqual([a]);
  });

  it('counts each cloud without its own filter', () => {
    const s = parseState('?cl=GCC', NOW);
    const rows = [gcc, ww, azure].map((i) => ({
      item: i,
      stage: i.stage,
      passes: (skip?: 'st' | 'fam' | 'cl') => itemPasses(i, s, skip),
    }));
    expect(countFacets(rows, [gcc], undefined, s, [gcc, ww, azure]).cl).toEqual({
      Worldwide: 2,
      GCC: 1,
      none: 1,
    });
  });
});

describe('facet counts', () => {
  it('counts each group without its own filter, and related content after source filters', () => {
    const a = item('1', { stage: 'ga' });
    const b = item('2', { productFamily: 'Azure', products: ['Azure Monitor'] });
    const s = parseState('?st=ga&fam=-Azure&hide=dev.to', NOW);
    const index: ResourceIndex = {
      items: {
        [a.id]: [
          ['docs', 'learn.microsoft.com', 1],
          ['qa', 'stackoverflow.com', 0],
          ['article', 'dev.to', 0],
        ],
      },
    };
    const rows = [a, b].map((i) => ({
      item: i,
      stage: i.stage,
      passes: (skip?: 'st' | 'fam') => itemPasses(i, s, skip),
    }));
    const c = countFacets(rows, [a], index, s, [a, b]);
    // Status counts ignore the status filter but keep "not Azure".
    expect(c.st).toEqual({ ga: 1 });
    // Family counts ignore the family filter but keep "GA only".
    expect(c.fam).toEqual({ 'Microsoft 365': 1 });
    expect(c.products['Microsoft 365']).toEqual([['Microsoft 365::Microsoft Teams', 1]]);
    // A product the filters leave nothing of stays listed, at 0.
    expect(c.products['Azure']).toEqual([['Azure::Azure Monitor', 0]]);
    expect(c.rel).toEqual({ docs: 1, community: 1 });
    expect(countFacets(rows, [a], index, { ...s, ms: true }, [a, b]).rel).toEqual({ docs: 1 });
  });

  it('counts areas under their product, and an area filter narrows like a product', () => {
    const call = item('1', { areas: ['Microsoft Teams::calling'] });
    const meet = item('2', { areas: ['Microsoft Teams::meetings', 'Microsoft Teams::calling'] });
    const chat = item('3', { areas: ['Microsoft Teams::chat'] });
    const s = parseState('?fam=Microsoft 365::Microsoft Teams::calling', NOW);
    expect([call, meet, chat].filter((i) => itemPasses(i, s)).map((i) => i.id.slice(-1))).toEqual(['1', '2']);
    const rows = [call, meet, chat].map((i) => ({
      item: i,
      stage: i.stage,
      passes: (skip?: 'st' | 'fam') => itemPasses(i, s, skip),
    }));
    const c = countFacets(rows, [call, meet], undefined, s, [call, meet, chat]);
    // Products stay products: the area keys don't leak into the product list.
    expect(c.products['Microsoft 365']).toEqual([['Microsoft 365::Microsoft Teams', 3]]);
    expect(c.areas['Microsoft 365::Microsoft Teams']).toEqual([
      ['Microsoft 365::Microsoft Teams::calling', 2],
      ['Microsoft 365::Microsoft Teams::chat', 1],
      ['Microsoft 365::Microsoft Teams::meetings', 1],
    ]);
    // An area filter survives a trip through the URL.
    expect(serializeState(s, NOW)).toBe('?fam=Microsoft+365::Microsoft+Teams::calling');
  });
});
