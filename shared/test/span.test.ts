// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import { dayDate, monthDate, quarterDate } from '../src/fuzzyDate.js';
import { itemSpan, primaryDate, spanOverlaps } from '../src/span.js';
import { matchesFilter, productKey } from '../src/filter.js';
import type { ItemSummary } from '../src/types.js';

describe('itemSpan', () => {
  it('draws preview → GA as a range ending at the end of the GA period', () => {
    const span = itemSpan({
      kind: 'roadmap',
      stage: 'public-preview',
      dates: { previewStart: monthDate(2026, 10)!, gaDate: monthDate(2027, 2)! },
    });
    expect(span).toEqual({
      kind: 'range',
      start: '2026-10-01',
      end: '2027-03-01',
      fuzzy: true,
      label: 'Preview October 2026 → GA February 2027',
    });
  });

  it('draws a single fuzzy roadmap date as a range over its uncertainty', () => {
    expect(
      itemSpan({ kind: 'roadmap', stage: 'planned', dates: { gaDate: quarterDate(2027, 2)! } }),
    ).toMatchObject({
      kind: 'range',
      start: '2027-04-01',
      end: '2027-07-01',
    });
  });

  it('draws exact days and announcements as points', () => {
    expect(
      itemSpan({ kind: 'roadmap', stage: 'ga', dates: { gaDate: dayDate(2026, 12, 4)! } }),
    ).toMatchObject({
      kind: 'point',
      fuzzy: false,
    });
    expect(
      itemSpan({ kind: 'announcement', stage: 'public-preview', dates: { announced: monthDate(2026, 11)! } }),
    ).toMatchObject({ kind: 'point', start: '2026-11-01', fuzzy: true });
  });

  it('shows only the retirement for retiring items', () => {
    const span = itemSpan({
      kind: 'roadmap',
      stage: 'retiring',
      dates: { gaDate: monthDate(2019, 1)!, retirementDate: monthDate(2027, 9)! },
    });
    expect(span).toMatchObject({ kind: 'range', start: '2027-09-01', label: 'Retirement September 2027' });
  });

  it('returns undefined without dates', () => {
    expect(itemSpan({ kind: 'roadmap', stage: 'planned', dates: {} })).toBeUndefined();
  });
});

describe('primaryDate', () => {
  it('picks the next milestone for the stage', () => {
    const dates = { previewStart: monthDate(2026, 10)!, gaDate: monthDate(2027, 2)! };
    expect(primaryDate({ stage: 'public-preview', dates })?.label).toBe('October 2026');
    expect(primaryDate({ stage: 'ga', dates })?.label).toBe('February 2027');
  });
});

describe('spanOverlaps', () => {
  const range = { kind: 'range' as const, start: '2027-01-01', end: '2027-04-01', fuzzy: true, label: '' };
  it('treats range ends as exclusive', () => {
    expect(spanOverlaps(range, '2027-04-01')).toBe(false);
    expect(spanOverlaps(range, '2027-03-31')).toBe(true);
    expect(spanOverlaps(range, undefined, '2027-01-01')).toBe(false);
  });
});

describe('matchesFilter', () => {
  const item: ItemSummary = {
    id: 'x',
    source: 'azure',
    sourceUrl: '',
    kind: 'roadmap',
    title: 'Managed OpenTelemetry collection',
    productFamily: 'Azure',
    products: ['Azure Monitor'],
    stage: 'public-preview',
    dates: { previewStart: monthDate(2026, 11)! },
    tags: ['DevOps'],
    accessMethod: 'self-serve-portal',
    publishedAt: '',
    lastModified: '',
  };
  it('matches family or product selections', () => {
    expect(matchesFilter(item, { selection: ['Azure'] })).toBe(true);
    expect(matchesFilter(item, { selection: [productKey('Azure', 'Azure Monitor')] })).toBe(true);
    expect(matchesFilter(item, { selection: [productKey('Azure', 'Azure Functions')] })).toBe(false);
  });
  it('matches every word of the text query', () => {
    expect(matchesFilter(item, { q: 'monitor opentelemetry' })).toBe(true);
    expect(matchesFilter(item, { q: 'monitor kubernetes' })).toBe(false);
  });
});
