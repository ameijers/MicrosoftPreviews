// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import { dayDate, monthDate, quarterDate } from '../src/fuzzyDate.js';
import {
  addQuarters,
  milestoneLabel,
  milestoneSummary,
  nextMilestone,
  quarterLabel,
  quarterStart,
  trimProductPrefix,
} from '../src/milestone.js';

const TODAY = '2026-12-05';

describe('nextMilestone', () => {
  it('picks the earliest date whose period has not ended', () => {
    const m = nextMilestone(
      {
        stage: 'public-preview',
        dates: { previewStart: monthDate(2026, 3)!, gaDate: quarterDate(2027, 1)! },
      },
      TODAY,
    );
    expect(m).toMatchObject({ kind: 'ga', past: false });
    expect(milestoneLabel(m!)).toBe(`GA ${quarterDate(2027, 1)!.label}`);
  });

  it('counts the current period as upcoming', () => {
    const m = nextMilestone({ stage: 'planned', dates: { previewStart: quarterDate(2026, 4)! } }, TODAY);
    expect(m).toMatchObject({ kind: 'preview', past: false });
  });

  it('falls back to the latest past date, marked past', () => {
    const m = nextMilestone({ stage: 'public-preview', dates: { previewStart: monthDate(2026, 3)! } }, TODAY);
    expect(m).toMatchObject({ kind: 'preview', past: true });
    expect(milestoneLabel(m!)).toMatch(/^In preview since /);
  });

  it('uses only the retirement date for retiring items, and announced when nothing else', () => {
    const retiring = nextMilestone(
      { stage: 'retiring', dates: { gaDate: monthDate(2020, 1)!, retirementDate: dayDate(2027, 3, 31)! } },
      TODAY,
    );
    expect(retiring).toMatchObject({ kind: 'retirement', past: false });
    expect(nextMilestone({ stage: 'ga', dates: { announced: dayDate(2026, 11, 2)! } }, TODAY)).toMatchObject({
      kind: 'announced',
      past: true,
    });
    expect(nextMilestone({ stage: 'unknown', dates: {} }, TODAY)).toBeUndefined();
  });
});

describe('milestoneSummary', () => {
  it('adds a later GA date to preview and rollout milestones only', () => {
    const dates = { previewStart: monthDate(2027, 2)!, gaDate: quarterDate(2027, 3)! };
    const m = nextMilestone({ stage: 'planned', dates }, TODAY)!;
    expect(milestoneSummary({ dates }, m)).toBe(
      `Preview ${monthDate(2027, 2)!.label} → GA ${quarterDate(2027, 3)!.label}`,
    );
    const ga = nextMilestone({ stage: 'public-preview', dates: { gaDate: quarterDate(2027, 3)! } }, TODAY)!;
    expect(milestoneSummary({ dates: { gaDate: quarterDate(2027, 3)! } }, ga)).toBe(
      `GA ${quarterDate(2027, 3)!.label}`,
    );
  });
});

describe('quarters', () => {
  it('finds, labels and steps quarters', () => {
    expect(quarterStart('2026-11-15')).toBe('2026-10-01');
    expect(quarterStart('2027-01-01')).toBe('2027-01-01');
    expect(quarterLabel('2026-10-01')).toBe('Q4 2026');
    expect(addQuarters('2026-10-01', 1)).toBe('2027-01-01');
    expect(addQuarters('2026-10-01', 5)).toBe('2028-01-01');
    expect(addQuarters('2026-10-01', -1)).toBe('2026-07-01');
  });
});

describe('trimProductPrefix', () => {
  it('drops the product name when it leads the title', () => {
    expect(trimProductPrefix('Microsoft Teams: Town hall recordings', 'Microsoft Teams')).toBe(
      'Town hall recordings',
    );
    expect(trimProductPrefix('Purview – Insider risk alerts in Copilot', 'Microsoft Purview')).toBe(
      'Insider risk alerts in Copilot',
    );
    expect(trimProductPrefix('Data Loss Prevention - Adaptive scopes', 'Microsoft Purview')).toBe(
      'Data Loss Prevention - Adaptive scopes',
    );
    // Too little left over: keep the full title.
    expect(trimProductPrefix('Teams: Bots', 'Microsoft Teams')).toBe('Teams: Bots');
  });
});
