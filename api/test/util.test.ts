// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import { familyForProduct, pickFamily } from '../src/adapters/productFamily.js';
import { normalizeTimestamp, odataDateTime } from '../src/util/dates.js';
import {
  extractLinks,
  htmlToText,
  normalizeUrl,
  sanitizeHtml,
  splitUrls,
  summarize,
  toSafeHtml,
  unwrapSafeLinks,
} from '../src/util/html.js';
import { itemId } from '../src/util/id.js';

const SAFE =
  'https://nam06.safelinks.protection.outlook.com/?url=https%3A%2F%2Faka.ms%2FDH_EHasv8-VM-Preview-Blog&data=05%7C02&reserved=0';

describe('urls', () => {
  it('unwraps Safe Links', () => {
    expect(unwrapSafeLinks(SAFE)).toBe('https://aka.ms/DH_EHasv8-VM-Preview-Blog');
    expect(unwrapSafeLinks('https://learn.microsoft.com/x')).toBe('https://learn.microsoft.com/x');
  });

  it.each([
    ['aka.ms/SDA-Public-Docs', 'https://aka.ms/SDA-Public-Docs'],
    ['https://m365.cloud.microsoft/launch/Clipchamp/  ', 'https://m365.cloud.microsoft/launch/Clipchamp/'],
    ['https://x.test/?a=1&amp;b=2', 'https://x.test/?a=1&b=2'],
    [SAFE, 'https://aka.ms/DH_EHasv8-VM-Preview-Blog'],
    ['TBD', undefined],
    ['', undefined],
    [null, undefined],
    ['javascript:alert(1)', undefined],
    ['just words', undefined],
  ])('normalizeUrl(%j) = %j', (input, expected) => {
    expect(normalizeUrl(input)).toBe(expected);
  });

  it('splits several links in one field', () => {
    expect(splitUrls('https://a.test/x; https://b.test/y')).toEqual(['https://a.test/x', 'https://b.test/y']);
    expect(splitUrls('aka.ms/one, https://b.test/y TBD')).toEqual(['https://aka.ms/one', 'https://b.test/y']);
    expect(splitUrls('TBD')).toEqual([]);
  });
});

describe('html', () => {
  it('removes scripts, event handlers and unsafe URLs', () => {
    const out = sanitizeHtml(
      '<p onclick="x()">a<script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">b</a><iframe src="https://evil"></iframe></p>',
    );
    expect(out).not.toMatch(/script|onclick|onerror|javascript|iframe|<img/i);
    expect(out).toContain('a');
  });

  it('makes links safe and unwrapped', () => {
    const out = sanitizeHtml(
      `<a href="${SAFE.replace(/&/g, '&amp;')}" title="Original URL: ${SAFE}">blog</a>`,
    );
    expect(out).toBe(
      '<a href="https://aka.ms/DH_EHasv8-VM-Preview-Blog" rel="noopener noreferrer" target="_blank">blog</a>',
    );
  });

  it('drops the editor junk attributes Azure descriptions carry', () => {
    expect(sanitizeHtml('<ul data-editing-info="{&quot;a&quot;:1}"><li>x</li></ul>')).toBe(
      '<ul><li>x</li></ul>',
    );
  });

  it('turns plain text into escaped paragraphs and leaves HTML to the sanitiser', () => {
    expect(toSafeHtml('a & b\n\nc')).toBe('<p>a &amp; b</p><p>c</p>');
    expect(toSafeHtml('<p>x</p>')).toBe('<p>x</p>');
    expect(toSafeHtml(null)).toBe('');
  });

  it('converts HTML to one line of text with entities decoded', () => {
    expect(htmlToText('<p>One&nbsp;&amp;&nbsp;two</p><ul><li>three</li></ul>')).toBe('One & two three');
  });

  it('summarises at a word boundary within the limit', () => {
    const text = 'word '.repeat(100).trim();
    const s = summarize(text, 50);
    expect(s.length).toBeLessThanOrEqual(50);
    expect(s.endsWith('word…')).toBe(true);
    expect(summarize('short')).toBe('short');
  });

  it('extracts unique, unwrapped links including bare URLs', () => {
    const links = extractLinks(
      `<a href="https://forms.office.com/r/abc">Sign up</a> <a href="https://forms.office.com/r/abc">again</a> see https://aka.ms/x.`,
    );
    expect(links).toEqual([
      { label: 'Sign up', url: 'https://forms.office.com/r/abc' },
      { label: 'https://aka.ms/x', url: 'https://aka.ms/x' },
    ]);
  });
});

describe('dates', () => {
  it('normalises source timestamps to ISO UTC', () => {
    expect(normalizeTimestamp('2026-12-04T23:55:00')).toBe('2026-12-04T23:55:00.000Z');
    expect(normalizeTimestamp('2026-12-03T17:00:34.3366848Z')).toBe('2026-12-03T17:00:34.336Z');
    expect(normalizeTimestamp('garbage')).toBeUndefined();
  });

  it('formats OData date-times without milliseconds', () => {
    expect(odataDateTime(new Date('2026-11-25T06:00:00.123Z'))).toBe('2026-11-25T06:00:00Z');
  });
});

describe('ids', () => {
  it('are stable and source-scoped', () => {
    expect(itemId('azure', '582683')).toBe(itemId('azure', '582683'));
    expect(itemId('azure', '1')).not.toBe(itemId('m365', '1'));
    expect(itemId('m365', '570156')).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe('product families', () => {
  it.each([
    ['Dynamics 365 Business Central', 'Dynamics 365'],
    ['Microsoft Contact Center Intelligence', 'Dynamics 365'],
    ['Power Apps', 'Power Platform'],
    ['Microsoft Copilot Studio', 'Power Platform'],
    ['Microsoft Dataverse', 'Power Platform'],
    ['Microsoft Purview', 'Security'],
    ['Microsoft Defender for Office 365', 'Security'],
    ['Microsoft Intune', 'Security'],
    ['Microsoft Entra', 'Security'],
    ['Microsoft Edge', 'Windows'],
    ['Windows 365', 'Windows'],
    ['Microsoft Teams', undefined],
    ['Azure Monitor', undefined],
  ])('familyForProduct(%j) = %j', (p, f) => {
    expect(familyForProduct(p)).toBe(f);
  });

  it('falls back when nothing matches, and breaks ties by first product', () => {
    expect(pickFamily([], 'Azure')).toBe('Azure');
    expect(pickFamily(['Microsoft Teams'], 'Microsoft 365')).toBe('Microsoft 365');
    expect(pickFamily(['Microsoft Purview', 'Power Apps'], 'Microsoft 365')).toBe('Security');
  });
});
