// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import type { FuzzyDate, ItemSummary } from '@radar/shared';
import { plainDate, productChoices, simpleReport, simpleSections } from '../src/simple';

const TODAY = '2026-12-08';
const day = (value: string): FuzzyDate => ({ value, precision: 'day', label: value });
const month = (value: string, label: string): FuzzyDate => ({ value, precision: 'month', label });
const quarter = (value: string, label: string): FuzzyDate => ({ value, precision: 'quarter', label });

function item(id: string, over: Partial<ItemSummary> = {}): ItemSummary {
  return {
    id: id.padStart(16, '0'),
    source: 'm365',
    sourceUrl: `https://example.test/${id}`,
    kind: 'roadmap',
    title: `Feature ${id}`,
    productFamily: 'Microsoft 365',
    products: ['Microsoft Teams'],
    stage: 'ga',
    dates: {},
    tags: [],
    accessMethod: 'unknown',
    publishedAt: '2026-01-01T00:00:00Z',
    lastModified: '2026-01-01T00:00:00Z',
    ...over,
  };
}

const ids = (s: ReturnType<typeof simpleSections>[number]) => s.entries.map((e) => e.item.id.slice(-1));

describe('simple view', () => {
  it('says dates the way people do', () => {
    expect(plainDate(day('2026-12-02'))).toBe('2 December 2026');
    expect(plainDate(month('2027-01-01', 'Jan 2027'))).toBe('January 2027');
    expect(plainDate(quarter('2027-01-01', 'Q1 2027'))).toBe('Q1 2027');
  });

  it('sorts features into new, coming and going', () => {
    const [fresh, coming, going] = simpleSections(
      [
        item('a', { dates: { gaDate: day('2026-12-02') } }),
        item('b', { stage: 'planned', dates: { gaDate: month('2027-01-01', 'January 2027') } }),
        item('c', { stage: 'retiring', dates: { retirementDate: day('2027-06-30') } }),
        // Too old, too far ahead, and a vague quarter that has started: in none of the lists.
        item('d', { dates: { gaDate: day('2026-09-01') } }),
        item('e', { stage: 'planned', dates: { gaDate: month('2027-09-01', 'September 2027') } }),
        item('f', { dates: { gaDate: quarter('2026-10-01', 'Q4 2026') } }),
      ],
      TODAY,
    );
    expect(ids(fresh!)).toEqual(['a']);
    expect(ids(coming!)).toEqual(['b']);
    expect(ids(going!)).toEqual(['c']);
    expect(fresh!.entries[0]!.sentence).toBe('Available to everyone since 2 December 2026');
    expect(coming!.entries[0]!.sentence).toBe('Release to everyone expected January 2027');
    expect(going!.entries[0]!.sentence).toBe('Retires 30 June 2027');
  });

  it('mentions the release that follows a preview, and warns that a rollout takes time', () => {
    const [fresh] = simpleSections(
      [
        item('a', {
          stage: 'public-preview',
          dates: { previewStart: day('2026-12-01'), gaDate: month('2027-02-01', 'February 2027') },
        }),
        item('b', { stage: 'rolling-out', dates: { rolloutStart: day('2026-12-03') } }),
      ],
      TODAY,
    );
    const said = Object.fromEntries(fresh!.entries.map((e) => [e.item.id.slice(-1), e.sentence]));
    expect(said.a).toBe('Try it now: in preview since 1 December 2026; full release expected February 2027');
    expect(said.b).toBe('Rolling out since 3 December 2026. It may not have reached your organisation yet');
  });

  it('lists each feature once per section: its latest new step, its next coming one', () => {
    const [fresh, coming] = simpleSections(
      [
        item('a', {
          dates: { previewStart: day('2026-11-20'), gaDate: day('2026-12-05') },
        }),
        item('b', {
          stage: 'planned',
          dates: { previewStart: day('2026-12-20'), gaDate: month('2027-02-01', 'February 2027') },
        }),
      ],
      TODAY,
    );
    expect(fresh!.entries.map((e) => e.milestone.stage)).toEqual(['ga']);
    expect(coming!.entries.map((e) => e.milestone.stage)).toEqual(['public-preview']);
  });

  it('offers products and areas to pick, most features first, without "other"', () => {
    const choices = productChoices([
      item('a', { areas: ['Microsoft Teams::calling'] }),
      item('b', { areas: ['Microsoft Teams::other'] }),
    ]);
    expect(choices.map(([, label, n]) => [label, n])).toEqual([
      ['Microsoft 365 (all)', 2],
      ['Microsoft Teams', 2],
      ['Teams · Calling & phone', 1],
    ]);
    expect(choices[2]![0]).toBe('Microsoft 365::Microsoft Teams::calling');
  });

  it('exports the three lists with their sentences', () => {
    const sections = simpleSections([item('a', { dates: { gaDate: day('2026-12-02') } })], TODAY);
    const { report, items } = simpleReport(sections, { filters: 'None', link: 'https://radar.test/simple' });
    expect(items).toHaveLength(1);
    expect(report.groups.map((g) => [g.family, g.items.length])).toEqual([
      ['New in the last 30 days', 1],
      ['Coming in the next 3 months', 0],
      ['Going away in the next 12 months', 0],
    ]);
    expect(report.groups[0]!.items[0]!.dates).toBe('Available to everyone since 2 December 2026');
  });
});
