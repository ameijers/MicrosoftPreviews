// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import type { MappedItem } from '@radar/shared';
import {
  azureAdapter,
  azurePageUrl,
  cleanAzureTitle,
  mapAzureItem,
  titleSignal,
  type AzureRawItem,
} from '../src/adapters/azure.js';
import type { FetchContext } from '../src/adapters/types.js';
import { itemId } from '../src/util/id.js';
import { NOW, sampleJson } from './fixtures.js';

const envelope = sampleJson<{ value: AzureRawItem[] }>('azure-updates.sample.json');
const raw = envelope.value;
const ctx = { now: NOW };
const mapped = azureAdapter.map(raw, ctx);
const byId = (id: string): MappedItem => {
  const m = mapped.find((x) => x.sourceId === id);
  if (!m) throw new Error(`sample ${id} missing`);
  return m;
};
const month = (value: string, label: string) => ({ value, precision: 'month', label });

describe('azure mapper — saved sample', () => {
  it('maps every sample item into valid items', () => {
    expect(mapped).toHaveLength(raw.length);
    for (const m of mapped) {
      expect(m.id).toBe(itemId('azure', m.sourceId));
      expect(m.source).toBe('azure');
      expect(m.sourceUrl).toBe(`https://azure.microsoft.com/updates?id=${encodeURIComponent(m.sourceId)}`);
      expect(m.summary.length).toBeLessThanOrEqual(300);
      expect(m.descriptionHtml).not.toMatch(/safelinks\.protection\.outlook\.com/i);
      expect(m.publishedAt).toMatch(/Z$/);
      for (const d of Object.values(m.dates)) expect(d!.precision).toBe('month');
    }
  });

  it('In development → private-preview, using the private preview date', () => {
    const m = byId('581308');
    expect(m.stage).toBe('private-preview');
    expect(m.dates).toEqual({ previewStart: month('2026-11-01', 'November 2026') });
    expect(m.title).toMatch(/^Azure DH\/EHasv8 VMs/);
    expect(m.productFamily).toBe('Azure');
  });

  it('unwraps Outlook Safe Links in descriptions', () => {
    const m = byId('581308');
    expect(m.descriptionHtml).toContain('href="https://aka.ms/DH_EHasv8-VM-Preview-Blog"');
  });

  it('In preview → public-preview, with the stage prefix removed from the title', () => {
    const m = byId('582683');
    expect(m.stage).toBe('public-preview');
    expect(m.title).toBe('Managed At-Scale OpenTelemetry Data Collection using Azure Monitor pipeline');
    expect(m.dates.previewStart).toEqual(month('2026-11-01', 'November 2026'));
    expect(m.kind).toBe('roadmap');
  });

  it('"Limited Preview:" → public-preview plus a Limited preview tag', () => {
    const m = byId('563097');
    expect(m.stage).toBe('public-preview');
    expect(m.tags).toContain('Limited preview');
  });

  it('tolerates the "Pulic Preview" typo', () => {
    const m = byId('581634');
    expect(m.stage).toBe('public-preview');
    expect(m.title).toBe('Azure Elastic SAN Next Generation');
  });

  it('Launched → ga with the GA date', () => {
    const m = byId('582734');
    expect(m.stage).toBe('ga');
    expect(m.dates.gaDate).toEqual(month('2026-12-01', 'December 2026'));
  });

  it('null status + Retirement ring → retiring with the retirement date', () => {
    const m = byId('568586');
    expect(m.sourceStatus).toBeNull();
    expect(m.stage).toBe('retiring');
    expect(m.dates.retirementDate).toEqual(month('2027-09-01', 'September 2027'));
    expect(m.kind).toBe('roadmap');
  });

  it('null status "Announcing:" post → ga announcement dated by its Effective ring', () => {
    const m = byId('582307');
    expect(m.stage).toBe('ga');
    expect(m.kind).toBe('announcement');
    expect(m.dates.gaDate).toEqual(month('2026-11-01', 'November 2026'));
    expect(m.title).toMatch(/^Azure File Sync in Australia Central/);
  });

  it('keeps legacy slug ids and old dates', () => {
    const id = '101-services-at-fedramp-high-as-azure-government-continues-expanding-capacity';
    const m = byId(id);
    expect(m.stage).toBe('ga');
    expect(m.dates.gaDate).toEqual(month('2020-03-01', 'March 2020'));
    expect(m.products.length).toBeGreaterThan(10);
    expect(m.tags).toEqual(expect.arrayContaining(['Compliance', 'Storage']));
  });
});

describe('azure stage rules — edge cases from the live data', () => {
  const base: AzureRawItem = {
    id: '1',
    title: 'x',
    description: '',
    status: null,
    created: '2026-01-01T00:00:00.0000000Z',
    modified: '2026-01-01T00:00:00.0000000Z',
  };

  it('title prefix wins when the status lags ("In preview" but titled Generally Available)', () => {
    const m = mapAzureItem(
      {
        ...base,
        title: 'Generally Available: Foo',
        status: 'In preview',
        availabilities: [{ ring: 'General Availability', year: 2026, month: 'October' }],
      },
      ctx,
    );
    expect(m.stage).toBe('ga');
    expect(m.dates.gaDate?.value).toBe('2026-10-01');
  });

  it('"Launched" + "Public Preview:" title means the preview launched', () => {
    expect(mapAzureItem({ ...base, title: 'Public Preview: Foo', status: 'Launched' }, ctx).stage).toBe(
      'public-preview',
    );
  });

  it('a GA post merely tagged Retirements is not retiring', () => {
    const m = mapAzureItem(
      { ...base, title: 'Generally Available: Migration tool', status: 'Launched', tags: ['Retirements'] },
      ctx,
    );
    expect(m.stage).toBe('ga');
  });

  it('a Retirements tag on an un-prefixed post is retiring', () => {
    expect(mapAzureItem({ ...base, title: 'Foo will be retired', tags: ['Retirements'] }, ctx).stage).toBe(
      'retiring',
    );
  });

  it('falls back to availabilities when the flat date fields are empty', () => {
    const m = mapAzureItem(
      {
        ...base,
        title: 'Public Preview: Foo',
        status: 'In preview',
        availabilities: [
          { ring: 'Preview', year: 2026, month: 'May' },
          { ring: 'General Availability', year: 2027, month: 'Jan' },
        ],
      },
      ctx,
    );
    expect(m.dates.previewStart?.value).toBe('2026-05-01');
    expect(m.dates.gaDate?.value).toBe('2027-01-01');
  });

  it('public preview items prefer the public preview date over the private one', () => {
    const m = mapAzureItem(
      {
        ...base,
        title: 'Public Preview: Foo',
        status: 'In preview',
        previewAvailabilityDate: '2026-09',
        privatePreviewAvailabilityDate: '2026-03',
      },
      ctx,
    );
    expect(m.dates.previewStart?.value).toBe('2026-09-01');
  });

  it('no status and no signals → unknown', () => {
    expect(mapAzureItem(base, ctx).stage).toBe('unknown');
  });

  describe('legacy posts with no status and no prefix', () => {
    it('a GA ring means ga', () => {
      const m = mapAzureItem(
        {
          ...base,
          title: 'Dedicated clusters in Azure Monitor logs now support any commitment tier',
          availabilities: [{ ring: 'General Availability', year: 2024, month: 'January' }],
        },
        ctx,
      );
      expect(m.stage).toBe('ga');
      expect(m.kind).toBe('announcement');
    });

    it('only a Preview ring means public-preview', () => {
      const m = mapAzureItem(
        {
          ...base,
          title: 'Azure Logic Apps workflow assistant in public preview',
          previewAvailabilityDate: '2023-11',
        },
        ctx,
      );
      expect(m.stage).toBe('public-preview');
    });

    it('retirement wording means retiring, without inventing a retirement date', () => {
      const m = mapAzureItem(
        {
          ...base,
          title: 'Important Notice: Azure Product Retirement: End of Life Announcement of Azure Maps Creator',
          availabilities: [{ ring: 'General Availability', year: 2024, month: 'March' }],
        },
        ctx,
      );
      expect(m.stage).toBe('retiring');
      expect(m.dates.retirementDate).toBeUndefined();
    });

    it.each([
      ['General availability: Azure Foo', 'ga'],
      ['Public Preview - Azure Compute Fleet', 'public-preview'],
    ])('%j → %s', (title, stage) => {
      expect(mapAzureItem({ ...base, title }, ctx).stage).toBe(stage);
    });
  });

  it('assigns security products to the Security family', () => {
    expect(mapAzureItem({ ...base, products: ['Microsoft Sentinel'] }, ctx).productFamily).toBe('Security');
  });

  it.each([
    ['Generally Availble: X', 'ga'],
    [' Generally Available: X', 'ga'],
    ['Public preview: X', 'public-preview'],
    ['[Launched] Generally Available: X', 'ga'],
    ['Private Preview: X', 'private-preview'],
    ['Retirement: X', 'retirement'],
    ['Announcing: X', 'announcement'],
    ['Azure Stream Analytics: X', undefined],
  ])('titleSignal(%j) = %s', (title, expected) => {
    expect(titleSignal(title)).toBe(expected);
  });

  it('cleanAzureTitle never returns an empty title', () => {
    expect(cleanAzureTitle('Retirement: ')).toBe('Retirement:');
  });
});

describe('azure fetch', () => {
  const logger = { info() {}, warn() {}, error() {} };
  const page = (n: number, start = 0) =>
    Array.from({ length: n }, (_, i) => ({ ...raw[0]!, id: String(start + i) }));

  function fakeHttp(pages: AzureRawItem[][], count: number) {
    const urls: string[] = [];
    let pauses = 0;
    return {
      urls,
      get pauses() {
        return pauses;
      },
      client: {
        getText: async () => ({ url: '', status: 200, headers: new Headers(), text: '' }),
        getJson: async <T>(url: string) => {
          urls.push(url);
          const i = urls.length - 1;
          return {
            '@odata.count': count,
            // The real service returns an internal host here; the adapter must ignore it.
            '@odata.nextLink': 'https://relcomms-prod-internal.azurefd.net/api/v2/azure/?$skip=100',
            value: pages[i] ?? [],
          } as T;
        },
        pause: async () => {
          pauses++;
        },
      },
    };
  }

  it('pages with $skip on the public host until the count is reached, pausing between pages', async () => {
    const f = fakeHttp([page(100), page(100, 100), page(5, 200)], 205);
    const res = await azureAdapter.fetch({ http: f.client, logger } as FetchContext);
    expect(res.raw).toHaveLength(205);
    expect(res.requests).toBe(3);
    expect(f.pauses).toBe(2);
    expect(
      f.urls.every((u) => u.startsWith('https://www.microsoft.com/releasecommunications/api/v2/azure?')),
    ).toBe(true);
    expect(f.urls.map((u) => new URL(u).searchParams.get('$skip'))).toEqual(['0', '100', '200']);
    expect(res.full).toBe(true);
  });

  it('de-duplicates items that shift between pages', async () => {
    const f = fakeHttp([page(100), [...page(1, 99), ...page(3, 100)]], 104);
    const res = await azureAdapter.fetch({ http: f.client, logger } as FetchContext);
    expect(res.raw).toHaveLength(103);
  });

  it('stops at maxPages', async () => {
    const f = fakeHttp([page(100), page(100, 100), page(100, 200)], 1000);
    const res = await azureAdapter.fetch({ http: f.client, logger, maxPages: 2 } as FetchContext);
    expect(res.requests).toBe(2);
  });

  it('builds incremental URLs with a modified filter, newest first', () => {
    const u = new URL(azurePageUrl(0, new Date('2026-11-01T00:00:00Z')));
    expect(u.searchParams.get('$filter')).toBe('modified gt 2026-11-01T00:00:00Z');
    expect(u.searchParams.get('$orderby')).toBe('modified desc');
    expect(u.searchParams.get('$top')).toBe('100');
  });
});
