// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import {
  compareFuzzyDates,
  fuzzyDateEnd,
  fuzzyDateHasPassed,
  fuzzyDateHasStarted,
  monthNumber,
  parseFuzzyDate,
  sameFuzzyDate,
} from '../src/fuzzyDate.js';

describe('parseFuzzyDate', () => {
  it.each([
    ['April CY2027', '2027-04-01', 'month', 'April 2027'], // M365 roadmap
    ['December CY2026', '2026-12-01', 'month', 'December 2026'],
    ['Apr 2027', '2027-04-01', 'month', 'April 2027'],
    ['september 2026', '2026-09-01', 'month', 'September 2026'],
    ['2026-11', '2026-11-01', 'month', 'November 2026'], // Azure Updates
    ['Q3 2026', '2026-07-01', 'quarter', 'Q3 2026'], // Fabric roadmap
    ['Q2 CY2027', '2027-04-01', 'quarter', 'Q2 2027'],
    ['CY2027 Q4', '2027-10-01', 'quarter', 'Q4 2027'],
    ['H2 2027', '2027-07-01', 'half', 'H2 2027'],
    ['CY2028', '2028-01-01', 'year', '2028'],
    ['2026-12-04', '2026-12-04', 'day', '4 Dec 2026'],
    ['2026-12-04T23:55:00', '2026-12-04', 'day', '4 Dec 2026'],
    ['2020-03-19T22:00:17.0000000Z', '2020-03-19', 'day', '19 Mar 2020'],
  ])('%s → %s (%s)', (input, value, precision, label) => {
    expect(parseFuzzyDate(input)).toEqual({ value, precision, label });
  });

  it.each([
    '',
    '   ',
    'TBD',
    null,
    undefined,
    'Q5 2027',
    '2027-13',
    '2027-02-30',
    'Smarch 2027',
    '1999',
    'soon',
  ])('returns undefined for %j instead of inventing a date', (input) => {
    expect(parseFuzzyDate(input)).toBeUndefined();
  });

  it('never adds precision the source did not give', () => {
    expect(parseFuzzyDate('Q2 2027')!.precision).toBe('quarter');
    expect(parseFuzzyDate('April CY2027')!.precision).toBe('month');
  });
});

describe('monthNumber', () => {
  it('accepts full names and abbreviations', () => {
    expect(monthNumber('January')).toBe(1);
    expect(monthNumber('sep')).toBe(9);
    expect(monthNumber('Sept')).toBe(9);
    expect(monthNumber('xx')).toBeUndefined();
  });
});

describe('fuzzyDateEnd', () => {
  it('computes the exclusive end of each precision', () => {
    expect(fuzzyDateEnd(parseFuzzyDate('2026-12-31')!)).toBe('2027-01-01');
    expect(fuzzyDateEnd(parseFuzzyDate('December CY2026')!)).toBe('2027-01-01');
    expect(fuzzyDateEnd(parseFuzzyDate('Q4 2026')!)).toBe('2027-01-01');
    expect(fuzzyDateEnd(parseFuzzyDate('H1 2027')!)).toBe('2027-07-01');
    expect(fuzzyDateEnd(parseFuzzyDate('2027')!)).toBe('2028-01-01');
  });
});

describe('comparisons', () => {
  const now = new Date('2026-12-05T12:00:00Z');
  it('knows whether a period has started or passed', () => {
    const dec = parseFuzzyDate('December CY2026')!;
    expect(fuzzyDateHasStarted(dec, now)).toBe(true);
    expect(fuzzyDateHasPassed(dec, now)).toBe(false);
    expect(fuzzyDateHasPassed(parseFuzzyDate('November CY2026')!, now)).toBe(true);
    expect(fuzzyDateHasStarted(parseFuzzyDate('Q1 2027')!, now)).toBe(false);
  });

  it('sorts by start, more precise first', () => {
    const list = ['Q2 2027', 'April 2027', '2027-03-15', '2027'].map((s) => parseFuzzyDate(s)!);
    expect(list.sort(compareFuzzyDates).map((d) => d.label)).toEqual([
      '2027',
      '15 Mar 2027',
      'April 2027',
      'Q2 2027',
    ]);
  });

  it('compares equality by value and precision', () => {
    expect(sameFuzzyDate(parseFuzzyDate('2027-04'), parseFuzzyDate('April CY2027'))).toBe(true);
    expect(sameFuzzyDate(parseFuzzyDate('Q2 2027'), parseFuzzyDate('April CY2027'))).toBe(false);
    expect(sameFuzzyDate(undefined, undefined)).toBe(true);
  });
});
