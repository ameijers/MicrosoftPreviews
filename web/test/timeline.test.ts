// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import type { FuzzyDate, ItemSummary } from '@radar/shared';
import { relatedCount } from '../src/counts';
import { parseState, serializeState } from '../src/state';
import {
  axisPct,
  groupRows,
  monthDate,
  monthsOf,
  quarterCounts,
  rowOf,
  shownRows,
  sliderOf,
  zoomLabel,
} from '../src/timeline';

const TODAY = '2026-12-06';
const NOW = new Date('2026-12-06T12:00:00Z');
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

describe('timeline rows', () => {
  it('runs each stage to the next one, and a GA with nothing after it to the end of the axis', () => {
    const r = rowOf(
      item('1', { dates: { previewStart: day('2025-05-19'), gaDate: day('2026-10-14') } }),
      TODAY,
    )!;
    expect(r.segs.map((s) => [s.stage, s.open, s.planned])).toEqual([
      ['public-preview', false, false],
      ['ga', true, false],
    ]);
    expect(r.segs[0]!.left).toBeCloseTo(axisPct('2025-05-19'));
    expect(r.segs[0]!.left + r.segs[0]!.width).toBeCloseTo(axisPct('2026-10-14') - 0.08);
    expect(r.marks).toHaveLength(2);
    expect(r.last).toEqual({ text: 'GA · Oct 2026', left: axisPct('2026-10-14') });
  });

  it('runs a preview with nothing after it to today, and draws future stages as planned', () => {
    const open = rowOf(item('2', { dates: { previewStart: day('2026-03-01') } }), TODAY)!;
    expect(open.segs[0]).toMatchObject({ open: true, planned: false });
    expect(open.segs[0]!.left + open.segs[0]!.width).toBeCloseTo(axisPct(TODAY) - 0.08);

    const planned = rowOf(
      item('3', { dates: { previewStart: day('2026-06-01'), gaDate: month('2027-03-01', 'March 2027') } }),
      TODAY,
    )!;
    expect(planned.segs.map((s) => s.planned)).toEqual([false, true]);
    expect(planned.milestones.map((m) => m.planned)).toEqual([false, true]);
  });

  it('marks retirement with a tick, skips stages sharing a date, and clips stages before 2024', () => {
    const r = rowOf(
      item('4', {
        stage: 'retiring',
        dates: { gaDate: day('2016-03-01'), retirementDate: day('2028-09-30') },
      }),
      TODAY,
    )!;
    expect(r.segs).toHaveLength(1);
    expect(r.segs[0]).toMatchObject({ stage: 'ga', clipped: true, left: 0 });
    expect(r.retire).toBeCloseTo(axisPct('2028-09-30'));

    const same = rowOf(
      item('5', {
        dates: {
          previewStart: month('2026-12-01', 'December 2026'),
          gaDate: month('2026-12-01', 'December 2026'),
        },
      }),
      TODAY,
    )!;
    expect(same.segs.map((s) => s.stage)).toEqual(['ga']);
    expect(rowOf(item('6'), TODAY)).toBeUndefined();
  });

  it('groups by family, puts lifecycles first, and always shows the selected feature', () => {
    const rows = [
      rowOf(item('7', { productFamily: 'Azure', dates: { gaDate: day('2026-12-01') } }), TODAY)!,
      rowOf(
        item('8', {
          productFamily: 'Azure',
          dates: { previewStart: day('2024-02-01'), gaDate: day('2025-01-01') },
        }),
        TODAY,
      )!,
      rowOf(item('9', { productFamily: 'Windows', dates: { gaDate: day('2026-01-01') } }), TODAY)!,
      rowOf(item('10', { productFamily: 'Azure', dates: { gaDate: day('2024-06-01') } }), TODAY)!,
    ];
    const groups = groupRows(rows);
    expect(groups.map((g) => g.family)).toEqual(['Azure', 'Windows']);
    expect(groups[0]!.rows.map((r) => r.item.id.slice(-2))).toEqual(['08', '07', '10']);
    // Two shown, plus the selected one; in date order.
    expect(shownRows(groups[0]!, 2, '0000000000000010').map((r) => r.item.id.slice(-2))).toEqual([
      '08',
      '10',
      '07',
    ]);
    expect(quarterCounts(rows).reduce((a, b) => a + b)).toBe(5);
    expect(quarterCounts(rows)[0]).toBe(1);
  });

  it('names months, keeps the zoom in the URL, and counts related links through the content filters', () => {
    expect(monthDate(day('2026-10-14'))).toBe('Oct 2026');
    // Months on screen; links from before the slider (5y, 2y, 1y) still work.
    expect(parseState('', NOW).zoom).toBe(24);
    expect(serializeState(parseState('?zoom=1y', NOW), NOW)).toBe('?zoom=12');
    expect(serializeState(parseState('?zoom=2y', NOW), NOW)).toBe('');
    expect(parseState('?zoom=999', NOW).zoom).toBe(60);
    expect(parseState('?zoom=abc', NOW).zoom).toBe(24);
    expect([monthsOf(0), monthsOf(100), monthsOf(sliderOf(24))]).toEqual([60, 6, 24]);
    expect([zoomLabel(24), zoomLabel(12), zoomLabel(18)]).toEqual(['2 years', '1 year', '18 months']);

    const index = {
      items: {
        a: [
          ['docs', 'learn.microsoft.com', 1],
          ['qa', 'stackoverflow.com', 0],
          ['sample', 'github.com', 0],
        ] as [never, string, 0 | 1][],
      },
    };
    expect(relatedCount('a', index, parseState('', NOW))).toBe(3);
    expect(relatedCount('a', index, parseState('?ms=1', NOW))).toBe(1);
    expect(relatedCount('a', index, parseState('?rel=-community&hide=github.com', NOW))).toBe(1);
  });
});
