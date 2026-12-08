// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import type { FuzzyDate, ItemSummary } from '@radar/shared';
import { buildReport, datesOf, mdText, toMarkdown } from '../src/report';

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

const INFO = { scope: 'Quarter view, Q4 2026', filters: 'None', link: 'https://radar.test/?quarter=2026-Q4' };
const NOW = new Date('2026-12-08T10:00:00Z');

describe('export report', () => {
  it('groups by family in the usual order, and sorts each by its first date', () => {
    const r = buildReport(
      [
        item('a', { productFamily: 'Azure', dates: { gaDate: month('2026-12-01', 'December 2026') } }),
        item('b', { dates: { gaDate: month('2026-11-01', 'November 2026') } }),
        item('c', { dates: { previewStart: month('2026-10-01', 'October 2026') } }),
      ],
      INFO,
      NOW,
    );
    expect(r.count).toBe(3);
    expect(r.generated).toBe('2026-12-08');
    expect(r.groups.map((g) => g.family)).toEqual(['Azure', 'Microsoft 365']);
    expect(r.groups[1]!.items.map((i) => i.title)).toEqual(['Feature c', 'Feature b']);
  });

  it('lists the dates in lifecycle order', () => {
    expect(
      datesOf({
        gaDate: month('2027-01-01', 'Q1 2027'),
        previewStart: month('2026-11-01', 'November 2026'),
      }),
    ).toBe('Preview November 2026 · GA Q1 2027');
  });

  it('keeps only https source links', () => {
    const r = buildReport([item('a', { sourceUrl: 'javascript:alert(1)' })], INFO, NOW);
    expect(r.groups[0]!.items[0]!.url).toBeUndefined();
    expect(toMarkdown(r)).not.toContain('javascript:');
  });

  it('escapes Markdown in titles, so a title cannot add links, HTML or headings', () => {
    expect(mdText('Use [this](https://evil.test) <b>now</b> # *really*')).toBe(
      String.raw`Use \[this\](https://evil.test) \<b\>now\</b\> \# \*really\*`,
    );
    const md = toMarkdown(buildReport([item('a', { title: 'A [b](c)\n# d' })], INFO, NOW));
    expect(md).toContain(String.raw`**A \[b\](c) \# d**`);
    expect(md).not.toMatch(/^# d/m);
  });

  it('writes a heading, the filters, a link back and one entry per feature', () => {
    const md = toMarkdown(
      buildReport(
        [
          item('a', {
            title: 'Teams: Live captions',
            dates: { gaDate: month('2026-11-01', 'November 2026') },
          }),
        ],
        INFO,
        NOW,
      ),
    );
    expect(md).toContain('# Preview Radar: Quarter view, Q4 2026');
    expect(md).toContain('- **Filters:** None');
    expect(md).toContain('<https://radar.test/?quarter=2026-Q4>');
    expect(md).toContain('## Microsoft 365 (1)');
    expect(md).toContain('- **Teams: Live captions**');
    expect(md).toContain('Public preview · GA November 2026');
    expect(md).toContain('[Microsoft Copilot Roadmap](https://example.test/a)');
  });
});
