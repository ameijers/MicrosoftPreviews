// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import type { FuzzyDate, ItemSummary, ResourceLink } from '@radar/shared';
import {
  cardOf,
  feedOf,
  isUnread,
  normalise,
  relative,
  relativeFuzzy,
  ruleOf,
  validWebhook,
} from '../src/watch';

const TODAY = '2026-12-06';
const day = (value: string): FuzzyDate => ({ value, precision: 'day', label: value });

function item(over: Partial<ItemSummary> = {}): ItemSummary {
  return {
    id: '00000000000000a1',
    source: 'm365',
    sourceUrl: 'https://example.test/a1',
    kind: 'roadmap',
    title: 'Copilot Notebooks',
    productFamily: 'Microsoft 365',
    products: ['Microsoft 365 Copilot'],
    stage: 'public-preview',
    dates: { previewStart: day('2025-05-19'), gaDate: day('2026-12-09') },
    tags: [],
    accessMethod: 'unknown',
    publishedAt: '2025-01-01T00:00:00Z',
    lastModified: '2026-12-01T00:00:00Z',
    ...over,
  };
}

describe('watchlist cards', () => {
  it('shows the current status and the next milestone with relative time', () => {
    const c = cardOf(item(), TODAY);
    expect(c.status).toBe('public-preview');
    expect(c.next).toEqual({
      stage: 'ga',
      label: 'Generally available',
      date: 'Dec 9, 2026',
      when: 'in 3 days',
    });
    expect(c.moved).toBeUndefined();
  });

  it('falls back to "since" when nothing is ahead, and warns when an announced date moved', () => {
    const done = cardOf(item({ dates: { gaDate: day('2026-10-14') } }), TODAY);
    expect(done.next).toBeUndefined();
    expect(done.since).toEqual({ date: 'Oct 14, 2026', when: '2 months ago' });

    const moved = cardOf(item({ dates: { gaDate: day('2027-02-10') } }), TODAY, [
      { at: '2026-12-03T06:00:00Z', field: 'dates.gaDate', from: day('2027-01-13'), to: day('2027-02-10') },
    ]);
    expect(moved.moved).toBe('Announced GA moved 4 weeks later');
  });

  it('words relative time like the design', () => {
    expect(relative('2026-12-06', TODAY)).toBe('today');
    expect(relative('2026-12-07', TODAY)).toBe('in 1 day');
    expect(relative('2027-10-06', TODAY)).toBe('in 10 months');
    expect(relative('2026-11-06', TODAY)).toBe('30 days ago');
  });
});

describe('the change feed', () => {
  const link = (over: Partial<ResourceLink>): ResourceLink => ({
    url: 'https://learn.microsoft.com/notebooks',
    title: 'What are Copilot Notebooks?',
    kind: 'docs',
    origin: 'microsoft',
    site: 'Microsoft Learn',
    provider: 'learn',
    score: 0.8,
    date: '2026-11-28T00:00:00Z',
    ...over,
  });

  it('lists milestones reached, date changes and new content, newest first', () => {
    const feed = feedOf(
      item({ dates: { previewStart: day('2026-11-18'), gaDate: day('2027-02-10') } }),
      TODAY,
      [
        { at: '2026-12-03T06:00:00Z', field: 'dates.gaDate', from: day('2027-01-13'), to: day('2027-02-10') },
        { at: '2026-11-04T06:00:00Z', field: 'dates.rolloutStart', from: null, to: day('2027-01-27') },
        { at: '2026-11-01T06:00:00Z', field: 'title', from: 'a', to: 'b' },
      ],
      [
        link({}),
        link({
          url: 'https://medium.com/x',
          title: 'Notebooks, compared',
          kind: 'article',
          origin: 'community',
        }),
        link({ url: 'https://learn.microsoft.com/old', date: '2024-01-01T00:00:00Z' }),
      ],
    );
    expect(feed.map((e) => [e.at, e.kind, e.text])).toEqual([
      ['2026-12-03', 'date', 'Announced GA moved from Jan 13, 2027 to Feb 10, 2027'],
      ['2026-11-28', 'content', 'New documentation: What are Copilot Notebooks?'],
      ['2026-11-28', 'content', 'New community article: Notebooks, compared'],
      ['2026-11-18', 'status', 'Entered public preview'],
      ['2026-11-04', 'date', 'Rollout announced for Jan 27, 2027'],
    ]);
    expect(feed.map(ruleOf)).toEqual(['dates', 'msdocs', 'community', 'status', 'dates']);
  });

  it('counts recent entries as new until they are marked read', () => {
    const [e] = feedOf(item({ dates: { previewStart: day('2026-12-01') } }), TODAY);
    expect(isUnread(e!, new Set(), TODAY)).toBe(true);
    expect(isUnread(e!, new Set([e!.id]), TODAY)).toBe(false);
    const [old] = feedOf(item({ dates: { previewStart: day('2026-09-01') } }), TODAY);
    expect(isUnread(old!, new Set(), TODAY)).toBe(false);
  });
});

describe('stored settings', () => {
  it('keeps what is valid and drops the rest', () => {
    const s = normalise({
      ids: ['00000000000000a1', 'bad id', '00000000000000a1'],
      read: [],
      settings: {
        rules: { status: false } as never,
        freq: 'hourly' as never,
        teams: true,
        teamsUrl: 'x',
        rss: false,
      },
    });
    expect(s.ids).toEqual(['00000000000000a1']);
    expect(s.settings.rules).toEqual({
      status: false,
      dates: true,
      msdocs: true,
      community: false,
      retire: true,
    });
    expect(s.settings.freq).toBe('daily');
    expect(s.settings.teams).toBe(true);
  });

  it('accepts only https webhooks', () => {
    expect(validWebhook('https://contoso.webhook.office.com/webhookb2/abc')).toBe(true);
    expect(validWebhook('http://contoso.webhook.office.com/x')).toBe(false);
    expect(validWebhook('javascript:alert(1)')).toBe(false);
  });
});

describe('dates only as precise as the source', () => {
  const month = (value: string, label: string): FuzzyDate => ({ value, precision: 'month', label });
  it('never words a month-precise date in days', () => {
    expect(relativeFuzzy(month('2026-12-01', 'December 2026'), TODAY)).toBe('this month');
    expect(relativeFuzzy(month('2026-09-01', 'September 2026'), TODAY)).toBe('2 months ago');
    expect(relativeFuzzy(month('2027-03-01', 'March 2027'), TODAY)).toBe('in 3 months');
    const [e] = feedOf(item({ dates: { gaDate: month('2026-12-01', 'December 2026') } }), TODAY);
    expect(e!.when).toBe('Dec 2026');
  });
});
