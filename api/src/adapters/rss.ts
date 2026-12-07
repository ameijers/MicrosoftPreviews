// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { XMLParser } from 'fast-xml-parser';
import { decode } from 'html-entities';

export interface RssItem {
  title: string;
  link: string;
  guid: string;
  pubDate: string;
  categories: { name: string; domain?: string }[];
  html: string;
}

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', textNodeName: '#text' });

const text = (v: unknown): string => {
  if (v === undefined || v === null) return '';
  if (typeof v === 'object' && v && '#text' in v) return String((v as { '#text': unknown })['#text']);
  return String(v);
};

/** Parses an RSS 2.0 feed into plain items (titles decoded; content:encoded preferred over description). */
export function parseRss(xml: string): RssItem[] {
  const doc = parser.parse(xml) as { rss?: { channel?: { item?: unknown } } };
  const raw = doc.rss?.channel?.item;
  const items = (Array.isArray(raw) ? raw : raw ? [raw] : []) as Record<string, unknown>[];
  return items.map((i) => {
    const cats = i.category === undefined ? [] : Array.isArray(i.category) ? i.category : [i.category];
    return {
      title: decode(text(i.title)).trim(),
      link: text(i.link).trim(),
      guid: text(i.guid).trim() || text(i.link).trim(),
      pubDate: text(i.pubDate).trim(),
      categories: cats.map((c) =>
        typeof c === 'object' && c
          ? {
              name: decode(text(c)).trim(),
              ...((c as Record<string, unknown>)['@_domain']
                ? { domain: String((c as Record<string, unknown>)['@_domain']) }
                : {}),
            }
          : { name: decode(String(c)).trim() },
      ),
      html: text(i['content:encoded']) || text(i.description),
    };
  });
}

/** RFC 822 pubDate → ISO, or undefined. */
export function rssDate(pubDate: string): string | undefined {
  const t = Date.parse(pubDate);
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}
