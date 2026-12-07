// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { createHash } from 'node:crypto';
import { parse, type HTMLElement } from 'node-html-parser';
import {
  dayDate,
  monthNumber,
  parseFuzzyDate,
  type FuzzyDate,
  type ItemDates,
  type MappedItem,
  type ProductFamily,
  type SourceId,
  type Stage,
} from '@radar/shared';
import { itemId } from '../util/id.js';
import { htmlToText, sanitizeHtml, summarize } from '../util/html.js';
import type { FetchContext, FetchResult, MapContext, SourceAdapter } from './types.js';
import { unknownAccess } from './types.js';

/**
 * Microsoft Learn "What's new" pages. Each page is HTML with month/week/version headings; entries are either
 * headings (Entra, Sentinel, Intune) or bullets (Purview, Defender XDR, Copilot Studio, Edge) or table rows
 * (Fabric). One generic parser, configured per page. See docs/sources.md "Secondary sources".
 */
export interface LearnPage {
  key: string;
  url: string;
  family: ProductFamily;
  products: string[];
  /** heading: each heading at `itemLevel` is an entry; bullets: each top-level list item; table: each row. */
  mode: 'heading' | 'bullets' | 'table';
  itemLevel?: 2 | 3 | 4;
  /** Stage when the entry's text doesn't say. */
  defaultStage: Stage;
  /** Only entries under headings whose id matches (e.g. Edge "feature-updates"). */
  sectionFilter?: RegExp;
  /** Entries whose label matches are documentation updates, not features: skipped. */
  skipLabel?: RegExp;
  /** Headings at this level become a tag (Purview solution, Intune category). */
  categoryLevel?: 2 | 3;
  /** Table mode: the stage per table, chosen by the id of the heading above the table. */
  tables?: { heading: RegExp; stage: Stage; dateColumn?: number; featureColumn: number }[];
}

export const LEARN_PAGES: LearnPage[] = [
  {
    key: 'entra',
    url: 'https://learn.microsoft.com/en-us/entra/fundamentals/whats-new',
    family: 'Security',
    products: ['Microsoft Entra'],
    mode: 'heading',
    itemLevel: 3,
    defaultStage: 'ga',
  },
  {
    key: 'intune',
    url: 'https://learn.microsoft.com/en-us/intune/whats-new/',
    family: 'Security',
    products: ['Microsoft Intune'],
    mode: 'heading',
    itemLevel: 4,
    categoryLevel: 3,
    defaultStage: 'ga',
  },
  {
    key: 'intune-in-development',
    url: 'https://learn.microsoft.com/en-us/intune/whats-new/in-development',
    family: 'Security',
    products: ['Microsoft Intune'],
    mode: 'heading',
    itemLevel: 3,
    categoryLevel: 2,
    defaultStage: 'planned',
  },
  {
    key: 'defender-xdr',
    url: 'https://learn.microsoft.com/en-us/defender-xdr/whats-new',
    family: 'Security',
    products: ['Microsoft Defender XDR'],
    mode: 'bullets',
    defaultStage: 'ga',
  },
  {
    key: 'purview',
    url: 'https://learn.microsoft.com/en-us/purview/whats-new',
    family: 'Security',
    products: ['Microsoft Purview'],
    mode: 'bullets',
    categoryLevel: 3,
    defaultStage: 'ga',
    skipLabel: /^updated\b/i,
  },
  {
    key: 'sentinel',
    url: 'https://learn.microsoft.com/en-us/azure/sentinel/whats-new',
    family: 'Security',
    products: ['Microsoft Sentinel'],
    mode: 'heading',
    itemLevel: 3,
    defaultStage: 'ga',
  },
  {
    key: 'copilot-studio',
    url: 'https://learn.microsoft.com/en-us/microsoft-copilot-studio/whats-new',
    family: 'Power Platform',
    products: ['Copilot Studio'],
    mode: 'bullets',
    defaultStage: 'ga',
  },
  {
    key: 'fabric',
    url: 'https://learn.microsoft.com/en-us/fabric/fundamentals/whats-new',
    family: 'Fabric',
    products: ['Microsoft Fabric'],
    mode: 'table',
    defaultStage: 'public-preview',
    tables: [
      { heading: /features-currently-in-preview/, stage: 'public-preview', featureColumn: 0 },
      { heading: /generally-available-features/, stage: 'ga', dateColumn: 0, featureColumn: 1 },
    ],
  },
];

export const EDGE_PAGES: LearnPage[] = [
  {
    key: 'edge-beta',
    url: 'https://learn.microsoft.com/en-us/deployedge/microsoft-edge-relnote-beta-channel',
    family: 'Windows',
    products: ['Microsoft Edge'],
    mode: 'bullets',
    sectionFilter: /^(feature-updates|announcements)/,
    defaultStage: 'public-preview',
  },
];

export interface LearnRawPage {
  key: string;
  url: string;
  html?: string;
  error?: string;
}

export interface LearnEntry {
  page: LearnPage;
  anchor?: string;
  title: string;
  html: string;
  date?: FuzzyDate;
  stage: Stage;
  tags: string[];
  platforms: string[];
}

// --- text helpers -----------------------------------------------------------------------------------------

const LABEL =
  /^\s*(?:\(\s*((?:public |private )?preview|general availability|generally available|ga)\s*\)\s*:?\s*|((?:public|private) preview|general availability|generally available|in preview|preview|plan for change|deprecated|retirement|new|updated)\s*(?:[-–:]\s+|:\s*))/i;

/** Splits a leading stage label ("Public Preview - ", "(Preview) ", "In preview: ") off the text. */
export function splitLabel(text: string): { label?: string; rest: string } {
  const m = LABEL.exec(text);
  if (!m) return { rest: text.trim() };
  return { label: (m[1] ?? m[2])!.toLowerCase(), rest: text.slice(m[0].length).trim() };
}

/** Stage from a label or from markers in the text; `fallback` when neither says. */
export function learnStage(label: string | undefined, text: string, fallback: Stage): Stage {
  const l = label ?? '';
  if (/private preview/.test(l)) return 'private-preview';
  if (/preview/.test(l)) return 'public-preview';
  if (/^(general availability|generally available|ga)$/.test(l)) return 'ga';
  if (/^(deprecated|retirement)$/.test(l)) return 'retiring';
  if (l === 'plan for change') return 'planned';
  if (l === 'new') return 'ga';
  if (/\bprivate preview\b/i.test(text)) return 'private-preview';
  if (/\((public )?preview\)|\bpublic preview\b|\bin preview\b|\bnow in preview\b/i.test(text))
    return 'public-preview';
  if (/\b(is|are) now generally available\b|\(generally available\)|\(general availability\)/i.test(text))
    return 'ga';
  if (
    /\b(is|are) (being )?(retired|retiring|deprecated)\b|\bretirement\b|\bwill be retired\b|\bdeprecating\b/i.test(
      text,
    )
  ) {
    return 'retiring';
  }
  return fallback;
}

/** "November 2026", "Week of November 30, 2026", "Version 159.0.4402.43: December 4, 2026". */
export function headingDate(text: string): FuzzyDate | undefined {
  const day = /([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{4})/.exec(text);
  if (day) {
    const month = monthNumber(day[1]!);
    if (month) return dayDate(Number(day[3]), month, Number(day[2]));
  }
  const month = /\b([A-Za-z]{3,9}) (\d{4})\b/.exec(text);
  if (month && monthNumber(month[1]!)) return parseFuzzyDate(`${month[1]} ${month[2]}`);
  return undefined;
}

/** A short title for a bullet: the part before "Name: description", else the first sentence. */
export function bulletTitle(text: string): string {
  const colon = /^([^:]{6,120}):\s/.exec(text);
  if (colon) return colon[1]!.trim();
  const sentence = /^(.{20,200}?[.!?])(\s|$)/.exec(text);
  return summarize(sentence ? sentence[1]!.replace(/\.$/, '') : text, 150);
}

const stripPreviewSuffix = (t: string) => t.replace(/\s*\((public |private )?preview\)\s*$/i, '').trim();
const clean = (t: string) => t.replace(/\s+/g, ' ').trim();

function absolutize(html: string, base: string): string {
  return html.replace(/\shref="([^"]*)"/gi, (_m, href: string) => {
    try {
      return ` href="${new URL(href, base).toString()}"`;
    } catch {
      return '';
    }
  });
}

// --- parser -----------------------------------------------------------------------------------------------

const headingLevel = (el: HTMLElement) => (/^H[1-6]$/.test(el.tagName) ? Number(el.tagName[1]) : undefined);

/** The element holding the article's sections: the parent of the first real content h2. */
function articleBody(root: HTMLElement): HTMLElement | undefined {
  const h2 = root.querySelectorAll('h2').find((h) => !(h.getAttribute('id') ?? '').startsWith('ms--'));
  return h2?.parentNode as HTMLElement | undefined;
}

export function parseLearnPage(page: LearnPage, html: string): LearnEntry[] {
  const root = parse(html);
  const body = articleBody(root);
  if (!body) return [];
  const blocks = body.childNodes.filter((n): n is HTMLElement => n.nodeType === 1);

  const entries: LearnEntry[] = [];
  let date: FuzzyDate | undefined;
  let category: string | undefined;
  let section = '';
  let sectionAnchor: string | undefined;
  let current: { heading: HTMLElement; parts: HTMLElement[] } | undefined;

  const pushHeadingEntry = () => {
    if (!current) return;
    const raw = clean(current.heading.text);
    const { label, rest } = splitLabel(raw);
    const bodyHtml = current.parts.map((p) => p.outerHTML).join('');
    const text = htmlToText(bodyHtml);
    const platforms = applies(current.parts);
    entries.push({
      page,
      ...(current.heading.getAttribute('id') ? { anchor: current.heading.getAttribute('id')! } : {}),
      title: stripPreviewSuffix(rest),
      html: bodyHtml,
      ...(date ? { date } : {}),
      stage: learnStage(label, `${raw} ${text}`, page.defaultStage),
      tags: [
        ...(category ? [category] : []),
        ...metaTags(current.parts[0] ? clean(current.parts[0].text) : ''),
      ],
      platforms,
    });
    current = undefined;
  };

  for (const el of blocks) {
    const level = headingLevel(el);
    if (level) {
      if (current && level <= (page.itemLevel ?? 3)) pushHeadingEntry();
      const text = clean(el.text);
      const id = el.getAttribute('id') ?? '';
      if (id.startsWith('ms--')) continue;
      const d = headingDate(text);
      if (d && level < (page.itemLevel ?? 9)) {
        date = d;
        if (level <= 2) category = undefined;
      } else if (page.categoryLevel === level) {
        category = text;
      }
      if (level <= 3) {
        section = id;
        sectionAnchor = id || sectionAnchor;
      }
      if (page.mode === 'heading' && level === page.itemLevel) current = { heading: el, parts: [] };
      continue;
    }

    if (page.mode === 'heading') {
      current?.parts.push(el);
      continue;
    }

    if (page.sectionFilter && !page.sectionFilter.test(section)) continue;

    // Bullets before the first dated heading are the page's intro links, not entries.
    if (page.mode === 'bullets' && date && (el.tagName === 'UL' || el.tagName === 'OL')) {
      for (const li of el.childNodes.filter(
        (n): n is HTMLElement => n.nodeType === 1 && (n as HTMLElement).tagName === 'LI',
      )) {
        const text = clean(li.text);
        if (text.length < 15) continue;
        const { label, rest } = splitLabel(text);
        if (label && page.skipLabel?.test(label)) continue;
        entries.push({
          page,
          ...(sectionAnchor ? { anchor: sectionAnchor } : {}),
          title: stripPreviewSuffix(bulletTitle(rest)),
          html: li.innerHTML,
          ...(date ? { date } : {}),
          stage: learnStage(label, text, page.defaultStage),
          tags: category ? [category] : [],
          platforms: [],
        });
      }
    }

    if (page.mode === 'table' && el.tagName === 'TABLE') {
      const spec = page.tables?.find((t) => t.heading.test(section));
      if (!spec) continue;
      for (const row of el.querySelectorAll('tbody tr')) {
        const cells = row.querySelectorAll('td');
        const feature = cells[spec.featureColumn];
        if (!feature) continue;
        const name = clean(feature.text);
        const rowDate =
          spec.dateColumn !== undefined ? headingDate(clean(cells[spec.dateColumn]?.text ?? '')) : undefined;
        const learnMore = cells[spec.featureColumn + 1];
        entries.push({
          page,
          ...(sectionAnchor ? { anchor: sectionAnchor } : {}),
          title: stripPreviewSuffix(name.replace(/\s*\(generally available\)\s*$/i, '')),
          html: learnMore ? learnMore.innerHTML : '',
          ...(rowDate ? { date: rowDate } : {}),
          stage: spec.stage,
          tags: [],
          platforms: [],
        });
      }
    }
  }
  pushHeadingEntry();
  return entries;
}

/** Intune's "Applies to:" list → platforms. */
function applies(parts: HTMLElement[]): string[] {
  // The label is a <p>, sometimes wrapped in a <div>; the list follows it.
  for (const part of parts) {
    const candidates = part.tagName === 'P' ? [part] : part.querySelectorAll('p');
    for (const p of candidates) {
      if (!/^applies to:?$/i.test(clean(p.text))) continue;
      const list = p.nextElementSibling ?? parts[parts.indexOf(part) + 1];
      if (list && (list.tagName === 'UL' || list.tagName === 'OL')) {
        return list.querySelectorAll('li').map((li) => clean(li.text));
      }
    }
  }
  return [];
}

/** Entra's first paragraph "Type: … Service category: … Product capability: …" → tags. */
function metaTags(firstParagraph: string): string[] {
  const m = /^Type:.*?Service category:\s*(.+?)\s+Product capability:\s*(.+)$/.exec(firstParagraph);
  return m ? [m[1]!.trim(), m[2]!.trim()] : [];
}

// --- mapping ----------------------------------------------------------------------------------------------

const hash = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 12);

export function mapLearnEntry(source: SourceId, entry: LearnEntry): MappedItem {
  const { page } = entry;
  // Bullets have no anchor of their own: identify them by page section and title.
  const key =
    page.mode === 'heading' && entry.anchor
      ? entry.anchor
      : `${entry.anchor ?? ''}:${hash(entry.title.toLowerCase())}`;
  const sourceId = `${page.key}:${key}`;
  const descriptionHtml = sanitizeHtml(absolutize(entry.html, page.url));
  const text = htmlToText(descriptionHtml);
  const dates: ItemDates = {};
  if (entry.date) {
    dates.announced = entry.date;
    if (entry.stage === 'public-preview' || entry.stage === 'private-preview')
      dates.previewStart = entry.date;
    if (entry.stage === 'ga') dates.gaDate = entry.date;
    if (entry.stage === 'rolling-out') dates.rolloutStart = entry.date;
  }
  return {
    id: itemId(source, sourceId),
    source,
    sourceId,
    sourceUrl: entry.anchor ? `${page.url}#${entry.anchor}` : page.url,
    sourceStatus: null,
    kind: 'announcement',
    title: entry.title || summarize(text, 120),
    summary: summarize(text || entry.title),
    descriptionHtml,
    productFamily: page.family,
    products: [...page.products],
    stage: entry.stage,
    dates,
    ...(entry.platforms.length ? { platforms: entry.platforms } : {}),
    howToAccess: unknownAccess(),
    tags: [...new Set(entry.tags)],
    publishedAt: entry.date ? `${entry.date.value}T00:00:00.000Z` : new Date(0).toISOString(),
  };
}

export interface LearnRaw {
  pages: LearnRawPage[];
}

function learnAdapter(id: SourceId, label: string, pages: LearnPage[]): SourceAdapter<LearnRaw> {
  return {
    id,
    label,
    incremental: false,
    async fetch(ctx: FetchContext): Promise<FetchResult<LearnRaw>> {
      const out: LearnRawPage[] = [];
      for (const [i, page] of pages.entries()) {
        if (i > 0) await ctx.http.pause(1000);
        try {
          const res = await ctx.http.getText(page.url);
          out.push({ key: page.key, url: page.url, html: res.text });
        } catch (e) {
          ctx.logger.warn('learn page failed', { page: page.key, error: String(e) });
          out.push({ key: page.key, url: page.url, error: String(e) });
        }
      }
      if (out.every((p) => p.error)) throw new Error(`All ${label} pages failed`);
      // Only a complete set of pages counts as a full snapshot (which may mark items as removed).
      const full = out.every((p) => !p.error);
      return { raw: { pages: out }, fetchedAt: new Date().toISOString(), full, requests: pages.length };
    },
    map(raw: LearnRaw, ctx: MapContext): MappedItem[] {
      const items = new Map<string, MappedItem>();
      for (const rawPage of raw.pages) {
        const page = pages.find((p) => p.key === rawPage.key);
        if (!page || !rawPage.html) continue;
        try {
          const entries = parseLearnPage(page, rawPage.html);
          if (entries.length === 0)
            ctx.logger?.warn('learn page produced no entries; layout changed?', { page: page.key });
          for (const e of entries) {
            const item = mapLearnEntry(id, e);
            if (!items.has(item.id)) items.set(item.id, item);
          }
        } catch (e) {
          ctx.logger?.warn('learn page could not be parsed', { page: page.key, error: String(e) });
        }
      }
      return [...items.values()];
    },
  };
}

export const learnAdapter_ = learnAdapter('learn', "Microsoft Learn — What's new", LEARN_PAGES);
export const edgeAdapter = learnAdapter('edge', 'Microsoft Edge Beta release notes', EDGE_PAGES);
export { learnAdapter_ as learnAdapter };
