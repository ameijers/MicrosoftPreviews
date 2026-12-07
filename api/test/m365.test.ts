// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import type { MappedItem } from '@radar/shared';
import { m365Adapter, mapM365Item, type M365RawItem } from '../src/adapters/m365.js';
import type { FetchContext } from '../src/adapters/types.js';
import { itemId } from '../src/util/id.js';
import { NOW, sampleJson } from './fixtures.js';

const raw = sampleJson<M365RawItem[]>('m365-roadmap.sample.json');
const ctx = { now: NOW };
const mapped = m365Adapter.map(raw, ctx);
const byId = (id: number): MappedItem => {
  const m = mapped.find((x) => x.sourceId === String(id));
  if (!m) throw new Error(`sample ${id} missing`);
  return m;
};

describe('m365 mapper — saved sample', () => {
  it('maps every sample item', () => {
    expect(mapped).toHaveLength(raw.length);
  });

  it('produces structurally valid items', () => {
    for (const m of mapped) {
      expect(m.id).toBe(itemId('m365', m.sourceId));
      expect(m.id).toMatch(/^[0-9a-f]{16}$/);
      expect(m.source).toBe('m365');
      expect(m.kind).toBe('roadmap');
      expect(m.sourceUrl).toBe(`https://www.microsoft.com/microsoft-365/roadmap?id=${m.sourceId}`);
      expect(m.title.length).toBeGreaterThan(0);
      expect(m.summary.length).toBeLessThanOrEqual(300);
      expect(m.summary).not.toMatch(/<[a-z]/i);
      expect(m.descriptionHtml).not.toMatch(/<script|on\w+=|javascript:/i);
      expect(m.publishedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
      expect(m.howToAccess).toEqual({ method: 'unknown', steps: [], links: [], confidence: 'unknown' });
      // Every date keeps the month precision the roadmap gives.
      for (const d of Object.values(m.dates)) expect(d!.precision).toBe('month');
    }
  });

  it('In development with a preview date that has started → public-preview', () => {
    const m = byId(570156);
    expect(m.stage).toBe('public-preview');
    expect(m.sourceStatus).toBe('In development');
    expect(m.dates).toEqual({
      previewStart: { value: '2026-10-01', precision: 'month', label: 'October 2026' },
      gaDate: { value: '2027-02-01', precision: 'month', label: 'February 2027' },
    });
    expect(m.productFamily).toBe('Microsoft 365');
    expect(m.products).toEqual(['Work IQ', 'Microsoft Copilot (Microsoft 365)']);
  });

  it('In development with a future preview date → planned', () => {
    const m = byId(581898);
    expect(m.stage).toBe('planned');
    expect(m.dates.previewStart?.label).toBe('February 2027');
    expect(m.productFamily).toBe('Dynamics 365');
  });

  it('In development without a preview date → planned, with GA only', () => {
    const m = byId(581864);
    expect(m.stage).toBe('planned');
    expect(m.dates).toEqual({ gaDate: { value: '2026-12-01', precision: 'month', label: 'December 2026' } });
  });

  it('Rolling out → rolling-out with rolloutStart', () => {
    const m = byId(581720);
    expect(m.stage).toBe('rolling-out');
    expect(m.dates.rolloutStart?.value).toBe('2026-12-01');
    expect(m.dates.gaDate?.value).toBe('2026-12-01');
  });

  it('Launched → ga; Dynamics 365 products go to the Dynamics 365 family', () => {
    const m = byId(580486);
    expect(m.stage).toBe('ga');
    expect(m.productFamily).toBe('Dynamics 365');
  });

  it('Cancelled → cancelled, keeping its dates and more-info link', () => {
    const m = byId(577814);
    expect(m.stage).toBe('cancelled');
    expect(m.dates.previewStart?.label).toBe('June 2026');
    expect(m.moreInfoLinks).toEqual([
      {
        label: 'More information',
        url: 'https://learn.microsoft.com/en-us/dynamics365/customer-insights/data/mcp-server-tools',
      },
    ]);
    // Title prefix "Dynamics 365 …" decides the family over the Copilot product tag.
    expect(m.productFamily).toBe('Dynamics 365');
  });

  it('normalises cloud instances and splits multiple more-info links', () => {
    const m = byId(582700);
    expect(m.clouds).toEqual(['Worldwide', 'GCC High', 'DoD']);
    expect(m.moreInfoLinks?.map((l) => l.url)).toEqual([
      'https://learn.microsoft.com/en-us/microsoftteams/conferencing-recording-consent',
      'https://learn.microsoft.com/en-us/microsoftteams/participant-agreement-recording-transcription',
    ]);
  });

  it('majority vote decides the family for multi-product items', () => {
    // Power Apps (Power Platform) vs Copilot + Work IQ (Microsoft 365)
    expect(byId(579976).productFamily).toBe('Microsoft 365');
  });

  it('keeps release phases as tags and platforms', () => {
    const m = byId(580889);
    expect(m.tags).toEqual(expect.arrayContaining(['Targeted Release', 'Current Channel', 'Preview']));
    expect(m.platforms?.length).toBeGreaterThan(0);
  });

  it('drops placeholder more-info links such as "TBD"', () => {
    expect(byId(576273).moreInfoLinks).toBeUndefined();
  });
});

describe('m365 mapper — edge cases', () => {
  const base: M365RawItem = {
    id: 1,
    title: 'Microsoft Purview: DLP for Copilot Studio agents',
    description: 'Plain text with <b>no</b> tags? No — "a & b" only.',
    moreInfoLink: 'aka.ms/some-link ',
    publicDisclosureAvailabilityDate: 'March CY2027',
    publicPreviewDate: '',
    created: '2026-12-04T23:55:00',
    modified: '2026-12-04T23:55:00',
    status: 'In development',
    tagsContainer: {
      products: [{ tagName: 'Microsoft Purview' }, { tagName: 'Microsoft Copilot Studio' }],
      releasePhase: [{ tagName: 'General Availability' }],
    },
  };

  it('treats a zone-less timestamp as UTC', () => {
    expect(mapM365Item(base, ctx).publishedAt).toBe('2026-12-04T23:55:00.000Z');
  });

  it('adds a scheme to bare aka.ms links', () => {
    expect(mapM365Item(base, ctx).moreInfoLinks?.[0]?.url).toBe('https://aka.ms/some-link');
  });

  it('title prefix beats the product vote', () => {
    expect(mapM365Item(base, ctx).productFamily).toBe('Security');
  });

  it('"Launched" with only a Preview release phase is a public preview', () => {
    const m = mapM365Item(
      { ...base, status: 'Launched', tagsContainer: { releasePhase: [{ tagName: 'Preview' }] } },
      ctx,
    );
    expect(m.stage).toBe('public-preview');
  });

  it('unknown status → unknown; unparseable dates are left out, never guessed', () => {
    const m = mapM365Item({ ...base, status: 'Something new', publicDisclosureAvailabilityDate: 'TBD' }, ctx);
    expect(m.stage).toBe('unknown');
    expect(m.dates).toEqual({});
  });

  it('escapes plain-text descriptions', () => {
    const m = mapM365Item({ ...base, description: 'Use a < b & c > d\n\nSecond paragraph' }, ctx);
    expect(m.descriptionHtml).toBe('<p>Use a &lt; b &amp; c &gt; d</p><p>Second paragraph</p>');
  });

  it('sanitises HTML descriptions', () => {
    const m = mapM365Item(
      {
        ...base,
        description: '<p onclick="x()">Hi<script>alert(1)</script> <a href="javascript:alert(1)">x</a></p>',
      },
      ctx,
    );
    expect(m.descriptionHtml).not.toMatch(/script|onclick|javascript/i);
    expect(m.summary).toBe('Hi x');
  });

  it('skips a broken item instead of failing the whole batch', () => {
    const warnings: unknown[] = [];
    const logger = { info() {}, warn: (...a: unknown[]) => warnings.push(a), error() {} };
    const out = m365Adapter.map([base, { id: 2 } as M365RawItem], { now: NOW, logger });
    expect(out).toHaveLength(1);
    expect(warnings).toHaveLength(1);
  });
});

describe('m365 fetch', () => {
  const logger = { info() {}, warn() {}, error() {} };
  const http = (payload: unknown, urls: string[]) => ({
    getText: async () => ({ url: '', status: 200, headers: new Headers(), text: '' }),
    getJson: async <T>(url: string) => {
      urls.push(url);
      return payload as T;
    },
    pause: async () => {},
  });

  it('fetches everything without a since date', async () => {
    const urls: string[] = [];
    const res = await m365Adapter.fetch({ http: http(raw, urls), logger } as FetchContext);
    expect(urls).toEqual(['https://www.microsoft.com/releasecommunications/api/v1/m365']);
    expect(res.full).toBe(true);
    expect(res.raw).toHaveLength(raw.length);
  });

  it('uses an OData modified filter for incremental runs', async () => {
    const urls: string[] = [];
    const res = await m365Adapter.fetch({
      http: http([], urls),
      logger,
      since: new Date('2026-11-25T06:00:00.123Z'),
    } as FetchContext);
    expect(decodeURIComponent(urls[0]!)).toBe(
      'https://www.microsoft.com/releasecommunications/api/v1/m365?$filter=modified gt 2026-11-25T06:00:00Z',
    );
    expect(res.full).toBe(false);
  });

  it('rejects a non-array payload', async () => {
    await expect(
      m365Adapter.fetch({ http: http({ value: [] }, []), logger } as FetchContext),
    ).rejects.toThrow(/expected an array/);
  });
});
