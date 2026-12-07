// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { parseFuzzyDate, type ItemDates, type MappedItem, type Stage } from '@radar/shared';
import { itemId } from '../util/id.js';
import { htmlToText, sanitizeHtml, summarize } from '../util/html.js';
import { familyForProduct } from './productFamily.js';
import { parseRss, rssDate, type RssItem } from './rss.js';
import type { FetchContext, FetchResult, SourceAdapter } from './types.js';
import { unknownAccess } from './types.js';

// --- Windows Insider blog ---------------------------------------------------------------------------------

export const WINDOWS_INSIDER_FEED = 'https://blogs.windows.com/windows-insider/feed/';

/** Weekly build announcements are release notes for many changes, not single previews: skipped. */
const BUILD_POST = /^(announcing|releasing)\b.*\bbuilds?\b|\bbuilds? \d{5}/i;

export function insiderStage(title: string): Stage {
  if (/\bprivate preview\b/i.test(title)) return 'private-preview';
  if (/\b(retir|deprecat|end of support)/i.test(title)) return 'retiring';
  if (/\bgenerally available\b|\bnow available to all\b/i.test(title)) return 'ga';
  return 'public-preview'; // available to Windows Insiders = a public preview
}

/** "Copilot Code (Preview) now available to Windows Insiders: build…" → "Copilot Code". */
export function insiderTitle(title: string): string {
  const m =
    /^(.+?)\s*(?:\((?:public )?preview\))?\s+(?:is |are )?(?:now )?(?:available|rolling out|begin(?:s|ning) rolling out)\b/i.exec(
      title,
    );
  const name = m?.[1]?.trim();
  return name && name.length >= 4 ? name : title.replace(/:.*$/, '').trim() || title;
}

export function mapInsiderPost(post: RssItem): MappedItem | undefined {
  if (BUILD_POST.test(post.title)) return undefined;
  const published = rssDate(post.pubDate);
  if (!published) return undefined;
  const stage = insiderStage(post.title);
  const day = parseFuzzyDate(published);
  const descriptionHtml = sanitizeHtml(post.html);
  const dates: ItemDates = day
    ? { announced: day, ...(stage === 'public-preview' ? { previewStart: day } : {}) }
    : {};
  return {
    id: itemId('windows-insider', post.guid),
    source: 'windows-insider',
    sourceId: post.guid,
    sourceUrl: post.link,
    sourceStatus: null,
    kind: 'announcement',
    title: post.title,
    summary: summarize(htmlToText(descriptionHtml)),
    descriptionHtml,
    productFamily: 'Windows',
    products: ['Windows Insider', insiderTitle(post.title)].filter((v, i, a) => a.indexOf(v) === i),
    stage,
    dates,
    howToAccess: unknownAccess(),
    tags: post.categories.map((c) => c.name),
    publishedAt: published,
  };
}

export const windowsInsiderAdapter: SourceAdapter<string> = {
  id: 'windows-insider',
  label: 'Windows Insider blog',
  incremental: false,
  async fetch(ctx: FetchContext): Promise<FetchResult<string>> {
    const res = await ctx.http.getText(WINDOWS_INSIDER_FEED);
    // The feed holds the latest posts only, so older items dropping out is not a removal: never "full".
    return { raw: res.text, fetchedAt: new Date().toISOString(), full: false, requests: 1 };
  },
  map(raw, ctx) {
    const out: MappedItem[] = [];
    for (const post of parseRss(raw)) {
      try {
        const item = mapInsiderPost(post);
        if (item) out.push(item);
      } catch (e) {
        ctx.logger?.warn('insider post could not be mapped', { guid: post.guid, error: String(e) });
      }
    }
    return out;
  },
};

// --- GitHub changelog -------------------------------------------------------------------------------------

export const GITHUB_FEED = 'https://github.blog/changelog/feed/';
export const githubFeedPage = (page: number) => (page <= 1 ? GITHUB_FEED : `${GITHUB_FEED}?paged=${page}`);
/** The feed has 10 posts per page; the first run reads this many pages, later runs stop at the last run. */
const GITHUB_FIRST_RUN_PAGES = 10;

export function githubStage(title: string, types: string[]): Stage {
  const t = title.toLowerCase();
  if (
    types.some((x) => /retired|deprecat/i.test(x)) ||
    /\b(deprecat|sunset|retir|closing down|end of life)/.test(t)
  ) {
    return 'retiring';
  }
  if (/\b(private|technical) preview\b/.test(t)) return 'private-preview';
  if (/\bpublic preview\b|\bin preview\b|\(preview\)|\bpreview\b/.test(t)) return 'public-preview';
  return 'ga'; // changelog posts announce shipped changes unless they say preview
}

export function mapGithubPost(post: RssItem): MappedItem | undefined {
  const published = rssDate(post.pubDate);
  if (!published) return undefined;
  const types = post.categories.filter((c) => c.domain === 'changelog-type').map((c) => c.name);
  const labels = post.categories.filter((c) => c.domain === 'changelog-label').map((c) => c.name);
  const stage = githubStage(post.title, types);
  const day = parseFuzzyDate(published);
  const descriptionHtml = sanitizeHtml(post.html);
  const products = labels.map((l) => (/^github\b/i.test(l) ? l : `GitHub ${l}`));
  const dates: ItemDates = day
    ? {
        announced: day,
        ...(stage === 'public-preview' || stage === 'private-preview' ? { previewStart: day } : {}),
        ...(stage === 'ga' ? { gaDate: day } : {}),
      }
    : {};
  return {
    id: itemId('github', post.guid),
    source: 'github',
    sourceId: post.guid,
    sourceUrl: post.link,
    sourceStatus: types.join(', ') || null,
    kind: 'announcement',
    title: post.title,
    summary: summarize(htmlToText(descriptionHtml)),
    descriptionHtml,
    productFamily: products.map(familyForProduct).find(Boolean) ?? 'Developer',
    products: products.length ? products : ['GitHub'],
    stage,
    dates,
    howToAccess: unknownAccess(),
    tags: types,
    publishedAt: published,
  };
}

export const githubAdapter: SourceAdapter<string[]> = {
  id: 'github',
  label: 'GitHub changelog',
  incremental: true,
  async fetch(ctx: FetchContext): Promise<FetchResult<string[]>> {
    const pages: string[] = [];
    const max = ctx.maxPages ?? GITHUB_FIRST_RUN_PAGES;
    for (let page = 1; page <= max; page++) {
      if (page > 1) await ctx.http.pause(1000);
      const xml = (await ctx.http.getText(githubFeedPage(page))).text;
      pages.push(xml);
      const posts = parseRss(xml);
      if (posts.length === 0) break;
      const oldest = Math.min(...posts.map((p) => Date.parse(p.pubDate)).filter((n) => !Number.isNaN(n)));
      if (ctx.since && oldest < ctx.since.getTime()) break;
    }
    return { raw: pages, fetchedAt: new Date().toISOString(), full: false, requests: pages.length };
  },
  map(raw, ctx) {
    const out = new Map<string, MappedItem>();
    for (const xml of raw) {
      for (const post of parseRss(xml)) {
        try {
          const item = mapGithubPost(post);
          if (item && !out.has(item.id)) out.set(item.id, item);
        } catch (e) {
          ctx.logger?.warn('github post could not be mapped', { guid: post.guid, error: String(e) });
        }
      }
    }
    return [...out.values()];
  },
};

// --- Microsoft Graph changelog ----------------------------------------------------------------------------

export const GRAPH_FEED = 'https://developer.microsoft.com/en-us/graph/changelog/rss';
export const GRAPH_CHANGELOG = 'https://developer.microsoft.com/en-us/graph/changelog';
/** The feed goes back to 2019; older API changes aren't news for a radar. */
const GRAPH_WINDOW_DAYS = 365;

/** The lines of a changelog entry: one `<div>` per schema change ("Added the X resource."). */
export function graphLines(html: string): string[] {
  return html
    .split(/<\/?div>/i)
    .map((part) => htmlToText(part).replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

const REMOVAL = /^(deprecated|removed|deleted)\b/i;

/** The change that best names the entry: a new resource, method or API before a new property. */
export function graphHeadline(lines: string[]): string {
  const pick =
    lines.find((l) => /^Added the \S+ (resource|method|API|function|action)\b/.test(l)) ??
    lines.find((l) => /^Added (support|the)\b/.test(l)) ??
    lines[0] ??
    '';
  return pick.replace(/\.$/, '');
}

export function graphStage(version: string, lines: string[]): Stage {
  if (lines.length > 0 && lines.every((l) => REMOVAL.test(l))) return 'retiring';
  return version === 'v1.0' ? 'ga' : 'public-preview';
}

export function mapGraphEntry(post: RssItem, now: Date): MappedItem | undefined {
  const published = rssDate(post.pubDate.replace(/ Z$/, ' GMT'));
  if (!published) return undefined;
  if (now.getTime() - Date.parse(published) > GRAPH_WINDOW_DAYS * 86_400_000) return undefined;
  const cats = post.categories.map((c) => c.name.toLowerCase());
  // "Prod"/"prd" entries are live changes; "Review" entries are proposals.
  if (!cats.some((c) => c === 'prod' || c === 'prd')) return undefined;
  const version = cats.includes('v1.0') ? 'v1.0' : 'beta';
  const descriptionHtml = sanitizeHtml(post.html);
  const lines = graphLines(post.html);
  if (lines.length === 0) return undefined;
  const area = post.title || 'Microsoft Graph';
  const stage = graphStage(version, lines);
  const day = parseFuzzyDate(published);
  const more = lines.length > 1 ? ` (+${lines.length - 1} more)` : '';
  const firstLink = /href="(https:\/\/learn\.microsoft\.com\/[^"]+)"/.exec(descriptionHtml)?.[1];
  const dates: ItemDates = day
    ? {
        announced: day,
        ...(stage === 'public-preview' ? { previewStart: day } : {}),
        ...(stage === 'ga' ? { gaDate: day } : {}),
      }
    : {};
  return {
    id: itemId('graph', post.guid),
    source: 'graph',
    sourceId: post.guid,
    sourceUrl: firstLink ?? GRAPH_CHANGELOG,
    sourceStatus: version,
    kind: 'announcement',
    title: summarize(`${area} API (${version}): ${graphHeadline(lines)}${more}`, 160),
    summary: summarize(lines.join(' ')),
    descriptionHtml,
    productFamily: 'Developer',
    products: ['Microsoft Graph'],
    stage,
    dates,
    howToAccess: unknownAccess(),
    tags: [area, `Graph ${version}`],
    publishedAt: published,
  };
}

export const graphAdapter: SourceAdapter<string> = {
  id: 'graph',
  label: 'Microsoft Graph changelog',
  incremental: false,
  async fetch(ctx: FetchContext): Promise<FetchResult<string>> {
    const res = await ctx.http.getText(GRAPH_FEED);
    // Older entries fall outside the window, which is not a removal: never "full".
    return { raw: res.text, fetchedAt: new Date().toISOString(), full: false, requests: 1 };
  },
  map(raw, ctx) {
    const out = new Map<string, MappedItem>();
    for (const post of parseRss(raw)) {
      try {
        const item = mapGraphEntry(post, ctx.now);
        if (item && !out.has(item.id)) out.set(item.id, item);
      } catch (e) {
        ctx.logger?.warn('graph entry could not be mapped', { guid: post.guid, error: String(e) });
      }
    }
    return [...out.values()];
  },
};
