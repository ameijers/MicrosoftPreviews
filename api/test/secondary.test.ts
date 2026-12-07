// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import {
  fabricAdapter,
  mapFabricFeature,
  parseFabricJson,
  parseFabricProducts,
  type FabricRow,
} from '../src/adapters/fabric.js';
import { githubAdapter, githubStage, insiderTitle, windowsInsiderAdapter } from '../src/adapters/feeds.js';
import {
  bulletTitle,
  edgeAdapter,
  headingDate,
  learnAdapter,
  learnStage,
  splitLabel,
} from '../src/adapters/learn.js';
import { mapMessage, messageStage } from '../src/adapters/messageCenter.js';
import { parseRss } from '../src/adapters/rss.js';
import { SAMPLE_RAW } from '../src/dev/samples.js';
import { NOW, sample } from './fixtures.js';

const ctx = { now: NOW };

describe('Learn helpers', () => {
  it.each([
    ['Public Preview - Hard deletion protection', 'public preview', 'Hard deletion protection'],
    ['General Availability - Guest sponsorship', 'general availability', 'Guest sponsorship'],
    [
      '(Preview) Alert grouping for custom detection rules',
      'preview',
      'Alert grouping for custom detection rules',
    ],
    ['In preview: Use DLP policies', 'in preview', 'Use DLP policies'],
    ['Plan for change - Retire legacy MFA', 'plan for change', 'Retire legacy MFA'],
    ['Domain filter in device inventory', undefined, 'Domain filter in device inventory'],
  ])('splitLabel(%j)', (input, label, rest) => {
    expect(splitLabel(input)).toEqual(label ? { label, rest } : { rest });
  });

  it('derives a stage from labels and text', () => {
    expect(learnStage('public preview', '', 'ga')).toBe('public-preview');
    expect(learnStage(undefined, 'Detect use of vulnerable apps (Preview)', 'ga')).toBe('public-preview');
    expect(learnStage(undefined, 'Workspaces V1 is retired.', 'public-preview')).toBe('retiring');
    expect(learnStage('plan for change', '', 'ga')).toBe('planned');
    expect(learnStage(undefined, 'A plain feature.', 'planned')).toBe('planned');
  });

  it('reads dates from month, week and version headings', () => {
    expect(headingDate('November 2026')?.label).toBe('November 2026');
    expect(headingDate('Week of November 30, 2026')?.label).toBe('30 Nov 2026');
    expect(headingDate('Version 159.0.4402.43: December 4, 2026')?.label).toBe('4 Dec 2026');
    expect(headingDate('App management')).toBeUndefined();
  });

  it('makes short titles for bullets', () => {
    expect(bulletTitle('Domain filter in device inventory portal: You can now filter.')).toBe(
      'Domain filter in device inventory portal',
    );
    expect(bulletTitle('Use memory with agents to carry preferences. More text follows here.')).toBe(
      'Use memory with agents to carry preferences',
    );
  });
});

describe('Learn adapter on the saved pages', () => {
  const items = learnAdapter.map(SAMPLE_RAW.learn!() as never, ctx);

  it('parses every configured page', () => {
    const pages = new Set(items.map((i) => i.sourceId.split(':')[0]));
    expect([...pages].sort()).toEqual(
      [
        'copilot-studio',
        'defender-xdr',
        'entra',
        'fabric',
        'intune',
        'intune-in-development',
        'purview',
        'sentinel',
      ].sort(),
    );
  });

  it('maps Entra headings with stage, month and service tags', () => {
    const item = items.find((i) => i.title === 'Hard deletion protection')!;
    expect(item).toMatchObject({
      source: 'learn',
      kind: 'announcement',
      stage: 'public-preview',
      productFamily: 'Security',
      products: ['Microsoft Entra'],
      tags: ['Entra Backup and Recovery'], // service category and product capability, deduplicated
    });
    expect(item.dates.previewStart?.label).toBe('November 2026');
    expect(item.sourceUrl).toBe(
      'https://learn.microsoft.com/en-us/entra/fundamentals/whats-new#public-preview---hard-deletion-protection',
    );
  });

  it('maps Intune in-development items as planned without dates, with platforms', () => {
    const item = items.find((i) => i.title === 'Disable MAC address randomization on macOS Wi-Fi profiles')!;
    expect(item.stage).toBe('planned');
    expect(item.dates).toEqual({});
    expect(item.platforms).toEqual(['macOS 15 and later']);
  });

  it('skips intro link lists and Purview "Updated" doc changes', () => {
    expect(items.some((i) => i.title.startsWith("What's new in Microsoft Defender"))).toBe(false);
    const purview = items.filter((i) => i.sourceId.startsWith('purview:'));
    expect(purview.length).toBeGreaterThan(5);
    expect(purview.some((i) => /^Updated\b/i.test(i.title))).toBe(false);
    expect(items.filter((i) => i.sourceId.startsWith('purview:')).every((i) => i.dates.announced)).toBe(true);
  });

  it('maps the Fabric preview table without dates and the GA table by month', () => {
    const fabric = items.filter((i) => i.sourceId.startsWith('fabric:'));
    expect(fabric.some((i) => i.stage === 'public-preview' && !i.dates.announced)).toBe(true);
    expect(fabric.some((i) => i.stage === 'ga' && i.dates.gaDate?.label === 'November 2026')).toBe(true);
    expect(fabric.every((i) => !/\(preview\)$/i.test(i.title))).toBe(true);
  });

  it('turns relative links absolute and keeps the HTML safe', () => {
    for (const i of items) {
      expect(i.descriptionHtml).not.toMatch(/<script|href="\//i);
      expect(i.id).toMatch(/^[0-9a-f]{16}$/);
    }
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
  });
});

describe('Edge adapter', () => {
  it('reads feature updates and announcements, not policy lists', () => {
    const items = edgeAdapter.map(SAMPLE_RAW.edge!() as never, ctx);
    expect(items.length).toBeGreaterThan(5);
    expect(items.every((i) => i.source === 'edge' && i.productFamily === 'Windows')).toBe(true);
    expect(items.some((i) => i.title.startsWith('AdHocCodeSigning'))).toBe(false);
    expect(items.find((i) => i.title.startsWith('Workspaces V1'))?.stage).toBe('retiring');
    expect(items.some((i) => i.stage === 'public-preview' && i.dates.previewStart?.precision === 'day')).toBe(
      true,
    );
  });
});

describe('Fabric roadmap', () => {
  it('repairs the almost-JSON and parses the sample', () => {
    const rows = parseFabricJson(sample('fabric-roadmap.raw.sample.txt')).results;
    expect(rows).toHaveLength(5);
  });

  it('reads the product list from the home page script', () => {
    const html =
      'x ProductFamily.id = "a821"; ProductFamily.name = "Data Factory"; ProductFamily.queryString = "datafactory"; y';
    expect(parseFabricProducts(html)).toEqual([
      { id: 'a821', name: 'Data Factory', queryString: 'datafactory' },
    ]);
  });

  const row = (o: Partial<FabricRow>): FabricRow => ({
    ReleaseItemID: 'r1',
    FeatureName: 'Oracle connector',
    ProductID: 'p1',
    ProductName: 'Data Factory',
    ReleaseType: 'Public preview',
    ReleaseStatus: 'Shipped',
    ReleaseDate: 'Q4 2025',
    FeatureDescription: 'Uses **Markdown** \\_escapes\\_',
    ...o,
  });

  it('merges preview and GA rows of one feature', () => {
    const item = mapFabricFeature(
      [
        row({}),
        row({
          ReleaseItemID: 'r2',
          ReleaseType: 'General availability',
          ReleaseStatus: 'Planned',
          ReleaseDate: 'Q3 2026',
        }),
      ],
      [{ id: 'p1', name: 'Data Factory', queryString: 'datafactory' }],
    );
    expect(item).toMatchObject({
      stage: 'public-preview',
      productFamily: 'Fabric',
      products: ['Data Factory'],
    });
    expect(item.dates.previewStart?.label).toBe('Q4 2025');
    expect(item.dates.gaDate?.label).toBe('Q3 2026');
    expect(item.sourceUrl).toBe('https://roadmap.fabric.microsoft.com/?product=datafactory&releaseItem=r1');
    expect(item.descriptionHtml).toContain('<strong>Markdown</strong>');
  });

  it('maps planned rows as planned and shipped GA as ga', () => {
    const products = [{ id: 'p1', name: 'Data Factory', queryString: 'datafactory' }];
    expect(mapFabricFeature([row({ ReleaseStatus: 'Planned' })], products).stage).toBe('planned');
    expect(mapFabricFeature([row({ ReleaseType: 'General availability' })], products).stage).toBe('ga');
  });

  it('maps the saved sample end to end', () => {
    const items = fabricAdapter.map(SAMPLE_RAW.fabric!() as never, ctx);
    expect(items).toHaveLength(5);
    expect(items.every((i) => i.dates.previewStart || i.dates.gaDate)).toBe(true);
  });
});

describe('Windows Insider feed', () => {
  it('keeps feature posts, skips build announcements', () => {
    const items = windowsInsiderAdapter.map(SAMPLE_RAW['windows-insider']!() as string, ctx);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      stage: 'public-preview',
      productFamily: 'Windows',
      kind: 'announcement',
    });
    expect(items[0]!.products).toEqual(['Windows Insider', 'Copilot Code']);
    expect(items[0]!.dates.previewStart?.label).toBe('4 Dec 2026');
  });

  it('extracts the feature name from post titles', () => {
    expect(insiderTitle('Copilot Code (Preview) now available to Windows Insiders: build the tool')).toBe(
      'Copilot Code',
    );
    expect(insiderTitle('New Start menu begins rolling out to Windows Insiders')).toBe('New Start menu');
  });
});

describe('GitHub changelog', () => {
  it('maps posts with labels as products and stage from the title', () => {
    const items = githubAdapter.map(SAMPLE_RAW.github!() as string[], ctx);
    expect(items).toHaveLength(3);
    const copilot = items.find((i) => i.title.startsWith('Copilot usage metrics'))!;
    expect(copilot.products).toContain('GitHub Copilot');
    expect(copilot.productFamily).toBe('Developer');
    expect(copilot.stage).toBe('ga');
  });

  it('reads preview and retirement wording', () => {
    expect(githubStage('Copilot code review is in public preview', [])).toBe('public-preview');
    expect(githubStage('Agent HQ technical preview', [])).toBe('private-preview');
    expect(githubStage('Deprecating the legacy API', [])).toBe('retiring');
    expect(githubStage('Something', ['Retired'])).toBe('retiring');
  });

  it('parses RSS categories with their domains', () => {
    const post = parseRss(sample('github-changelog.rss.sample.xml'))[0]!;
    expect(post.categories[0]).toEqual({ name: 'Improvement', domain: 'changelog-type' });
  });
});

describe('Message Center (feature-flagged)', () => {
  it('maps a Graph message', () => {
    const item = mapMessage({
      id: 'MC1509789',
      title: 'Microsoft Edge: XSLT will be disabled',
      category: 'planForChange',
      services: ['Microsoft Edge'],
      tags: ['Retirement', 'Admin impact'],
      startDateTime: '2026-11-19T20:00:00Z',
      actionRequiredByDateTime: '2027-03-01T00:00:00Z',
      body: { content: '<p>Details <script>x</script></p>' },
    });
    expect(item).toMatchObject({ stage: 'retiring', productFamily: 'Windows', source: 'message-center' });
    expect(item.dates.retirementDate?.label).toBe('1 Mar 2027');
    expect(item.descriptionHtml).toBe('<p>Details </p>');
    expect(messageStage({ id: 'x', title: 'New feature rolling out' })).toBe('rolling-out');
  });
});
