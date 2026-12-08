// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { createHash } from 'node:crypto';
import { parse, type HTMLElement } from 'node-html-parser';
import {
  dayDate,
  fuzzyDateHasStarted,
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
import { familyForProduct, pickFamily } from './productFamily.js';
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
  tables?: LearnTable[];
  /** Bullets mode: the title is the bullet's first bold text, and "[Windows, Web]" after it are platforms. */
  strongTitle?: boolean;
  /** Bullets mode: read the stage from the title only (the body text is long and mentions previews loosely). */
  stageFromTitle?: boolean;
  /** Entries whose text matches are skipped (e.g. release notes that repeat a roadmap item). */
  skipText?: RegExp;
  /** The category heading is the entry's product (Copilot release notes: "Teams", "Excel"). */
  categoryAsProduct?: boolean;
  /** Identify entries by title alone, so one repeated under several dates is a single item. */
  idByTitle?: boolean;
  /** The prefix of the entries' source ids, when it must not change with the page (default: key). */
  idPrefix?: string;
  /** One product per entry, named by the entry itself (lifecycle pages); the family is guessed per name. */
  titleIsProduct?: boolean;
}

export interface LearnTable {
  heading: RegExp;
  stage: Stage;
  featureColumn: number;
  dateColumn?: number;
  /** The cell with the details (default: the column after the feature). */
  detailColumn?: number;
  /** A cell whose text becomes a tag (Azure DevOps "Area"). */
  tagColumn?: number;
  /**
   * What the date says: when it was announced (the default; GA tables use it as the GA date), when it is
   * planned to ship, or when the product retires.
   */
  when?: 'announced' | 'target' | 'retirement';
  /** Skip rows without a date (old Windows deprecations give a version number instead). */
  requireDate?: boolean;
  /** One entry per line of the feature cell (lifecycle pages list several products per row). */
  splitLines?: boolean;
  /** The bold text in the feature cell is the title, the rest of the cell the description. */
  boldTitle?: boolean;
  /** Rows whose title matches are skipped (routine posts such as monthly update notices). */
  skipTitle?: RegExp;
  /** The stage read from the title, when the table's stage isn't the same for every row. */
  stageOf?: (title: string) => Stage;
  /** The feature cell's id is the row's anchor (and identifies it, so a retitled row stays one item). */
  cellAnchor?: boolean;
}

/** Windows message center: what a routine post looks like (updates, office hours, recaps, reminders). */
export const WINDOWS_MC_ROUTINE =
  /security update is (now )?available|non-security preview update|out-of-band|office hours|news you can use|^\d+-day reminder|^reminder:|time ?zone|daylight saving|outage|^it resources|^what's new and what's next|^how to get|\bblog\b|\bguide\b|guidance|best practices/i;

/** Windows message center: the stage a post's title implies. */
export function windowsMessageStage(title: string): Stage {
  if (/\bprivate preview\b/i.test(title)) return 'private-preview';
  if (/\bpublic preview\b|\bin preview\b/i.test(title)) return 'public-preview';
  if (
    /\b(retire|retiring|retirement|deprecat|removal of|removing|end of (updates|support|servicing|mainstream)|reached end|reach end)/i.test(
      title,
    )
  )
    return 'retiring';
  if (
    /^(take action|action recommended|prepare for|plan for)\b|\bhardening\b|\benforcement\b|\bbecoming\b|\brotation\b/i.test(
      title,
    )
  )
    return 'planned';
  return 'ga';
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
  {
    key: 'm365-copilot',
    url: 'https://learn.microsoft.com/en-us/copilot/microsoft-365/release-notes',
    family: 'Microsoft 365',
    products: ['Microsoft 365 Copilot'],
    mode: 'bullets',
    // h2 release date → h3 product → one bullet per feature, its name in bold, then "[Windows, Web]".
    categoryLevel: 3,
    categoryAsProduct: true,
    strongTitle: true,
    stageFromTitle: true,
    defaultStage: 'ga',
    // Notes with a roadmap ID repeat a Copilot Roadmap item, which the radar already has.
    skipText: /\bRoadmap IDs?:/i,
    idByTitle: true,
  },
  {
    key: 'windows-deprecated',
    url: 'https://learn.microsoft.com/en-us/windows/whats-new/deprecated-features',
    family: 'Windows',
    products: ['Windows'],
    mode: 'table',
    defaultStage: 'retiring',
    tables: [
      // Feature | Details and mitigation | Deprecation announced (a date, or a Windows version for old ones).
      {
        heading: /^deprecated-features/,
        stage: 'retiring',
        featureColumn: 0,
        dateColumn: 2,
        requireDate: true,
      },
    ],
  },
  {
    key: 'windows-message-center',
    url: 'https://learn.microsoft.com/en-us/windows/release-health/windows-message-center',
    family: 'Windows',
    products: ['Windows'],
    mode: 'table',
    defaultStage: 'ga',
    tables: [
      // "Recent announcements": Message (bold title, then the post) | Date ("2026-12-07 10:00 PT").
      {
        heading: /^recent-announcements/,
        stage: 'ga',
        featureColumn: 0,
        dateColumn: 1,
        boldTitle: true,
        cellAnchor: true,
        requireDate: true,
        skipTitle: WINDOWS_MC_ROUTINE,
        stageOf: windowsMessageStage,
      },
    ],
  },
  {
    key: 'azure-devops',
    url: 'https://learn.microsoft.com/en-us/azure/devops/release-notes/features-timeline',
    family: 'Developer',
    products: ['Azure DevOps'],
    mode: 'table',
    defaultStage: 'planned',
    tables: [
      // Timeframe (spans its rows) | Feature (linked to its roadmap page) | Area.
      {
        heading: /^azure-devops-services$/,
        stage: 'planned',
        dateColumn: 0,
        featureColumn: 1,
        detailColumn: 1,
        tagColumn: 2,
        when: 'target',
      },
    ],
  },
];

/** "Ending support in <year>": retirements and ends of support, this year's and next year's pages. */
export const lifecyclePages = (year: number): LearnPage[] =>
  [year, year + 1].map((y) => ({
    key: `eos-${y}`,
    url: `https://learn.microsoft.com/en-us/lifecycle/end-of-support/end-of-support-${y}`,
    family: 'Microsoft 365',
    products: [],
    mode: 'table',
    defaultStage: 'retiring',
    idPrefix: 'lifecycle',
    titleIsProduct: true,
    // "Moving to Extended Support" isn't an end, and "Additional Azure Changes" repeat Azure Updates.
    tables: [/^product-retirements/, /^end-of-servicing/, /^products-reaching-end-of-support/].map(
      (heading) => ({
        heading,
        stage: 'retiring' as const,
        featureColumn: 0,
        dateColumn: 1,
        detailColumn: 0,
        when: 'retirement' as const,
        splitLines: true,
      }),
    ),
  }));

export const LIFECYCLE_PAGES = lifecyclePages(new Date().getUTCFullYear());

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
  /** What the date says (see LearnTable.when); preview marks a planned preview rather than GA. */
  when?: 'announced' | 'target' | 'retirement';
  preview?: boolean;
  stage: Stage;
  tags: string[];
  platforms: string[];
  /** The entry's own page, when it has one (DevOps roadmap items, lifecycle product pages). */
  url?: string;
  /** Products, when they come from the entry rather than the page. */
  products?: string[];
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

export function parseLearnPage(page: LearnPage, html: string, now = new Date()): LearnEntry[] {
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
        if (page.skipText?.test(text)) continue;
        const strong = page.strongTitle ? li.querySelector('strong') : null;
        const { label, rest } = splitLabel(strong ? clean(strong.text) : text);
        if (label && page.skipLabel?.test(label)) continue;
        const title = stripPreviewSuffix(strong ? rest : bulletTitle(rest));
        const platforms = strong ? bracketList(text.slice(clean(strong.text).length)) : [];
        entries.push({
          page,
          ...(sectionAnchor ? { anchor: sectionAnchor } : {}),
          title,
          // The bold title (and its platforms) is the item's title: leave it out of the description.
          html: strong ? li.innerHTML.replace(/^\s*<p>\s*<strong>[\s\S]*?<\/p>/i, '') : li.innerHTML,
          ...(date ? { date } : {}),
          stage: learnStage(
            label,
            page.stageFromTitle ? clean(strong?.text ?? title) : text,
            page.defaultStage,
          ),
          tags: category && !page.categoryAsProduct ? [category] : [],
          platforms,
          ...(page.categoryAsProduct && category ? { products: [category.replace(/\s+\d+$/, '')] } : {}),
        });
      }
    }

    if (page.mode === 'table' && el.tagName === 'TABLE') {
      const spec = page.tables?.find((t) => t.heading.test(section));
      if (spec) entries.push(...tableEntries(page, spec, el, sectionAnchor, now));
    }
  }
  pushHeadingEntry();
  return entries;
}

/** The rows of one table; a cell spanning several rows (DevOps "Timeframe") counts for each of them. */
function tableEntries(
  page: LearnPage,
  spec: LearnTable,
  table: HTMLElement,
  anchor: string | undefined,
  now: Date,
): LearnEntry[] {
  const out: LearnEntry[] = [];
  const headers = table.querySelectorAll('thead th').map((th) => clean(th.text));
  // Without a <thead> (the Windows message center), the widest row says how many columns there are.
  const columns = Math.max(
    headers.length,
    ...table.querySelectorAll('tbody tr').map((r) => r.querySelectorAll('td').length),
    1,
  );
  const spanning: { cell: HTMLElement; rows: number }[] = [];
  for (const row of table.querySelectorAll('tbody tr')) {
    const own = row.querySelectorAll('td');
    const cells: HTMLElement[] = [];
    for (let c = 0, o = 0; c < columns; c++) {
      const span = spanning[c];
      if (span && span.rows > 0) {
        cells.push(span.cell);
        span.rows--;
        continue;
      }
      const cell = own[o++];
      if (!cell) break;
      cells.push(cell);
      const rows = Number(cell.getAttribute('rowspan') ?? 1);
      if (rows > 1) spanning[c] = { cell, rows: rows - 1 };
    }
    const feature = cells[spec.featureColumn];
    if (!feature) continue;
    const dateText = spec.dateColumn !== undefined ? clean(cells[spec.dateColumn]?.text ?? '') : '';
    // "December 1, 2026", or a quarter ("2026 Q4") on the DevOps timeline.
    const rowDate = dateText
      ? (headingDate(dateText) ?? isoDay(dateText) ?? parseFuzzyDate(dateText))
      : undefined;
    if (spec.requireDate && !rowDate) continue;
    const when = spec.when ?? 'announced';
    const detail = cells[spec.detailColumn ?? spec.featureColumn + 1];
    const tag = spec.tagColumn !== undefined ? clean(cells[spec.tagColumn]?.text ?? '') : '';
    const bold = spec.boldTitle ? feature.querySelector('b, strong') : null;
    const names = spec.splitLines
      ? cellLines(feature)
      : [{ text: clean(bold ? bold.text : feature.text), el: bold ? parse('') : feature }];
    for (const name of names) {
      if (!name.text) continue;
      if (spec.skipTitle?.test(name.text)) continue;
      const preview = /\((public |private )?preview\)/i.test(name.text);
      const href =
        name.el.querySelector('a')?.getAttribute('href') ??
        (name.el.tagName === 'A' ? name.el.getAttribute('href') : undefined);
      const title = stripPreviewSuffix(
        name.text
          .replace(/\s*\(generally available\)\s*$/i, '')
          .replace(/^\(updated\)\s*|^updated:\s*|\s*\(updated\)$/i, ''),
      );
      let stage = spec.stageOf ? spec.stageOf(title) : spec.stage;
      // A planned preview whose quarter has begun is in preview (as on the Copilot Roadmap).
      if (when === 'target' && preview && rowDate && fuzzyDateHasStarted(rowDate, now))
        stage = 'public-preview';
      // A planned "Retire Node 6…" or "Deprecate old tasks…" is a retirement.
      if (when === 'target' && /^(retire|deprecate|remove)\b/i.test(title)) stage = 'retiring';
      out.push({
        page,
        ...(spec.cellAnchor && feature.getAttribute('id')
          ? { anchor: feature.getAttribute('id')! }
          : anchor
            ? { anchor }
            : {}),
        title,
        html: bold
          ? // The title is the bold text: the description is the rest of the cell.
            feature.innerHTML.replace(
              /^[\s\S]*?<\/(b|strong)>(\s*<a [^>]*heading-anchor[^>]*><\/a>)?(\s*<br\s*\/?>)?/i,
              '',
            )
          : detail && detail !== feature
            ? detail.innerHTML
            : spec.splitLines && spec.dateColumn !== undefined
              ? // Lifecycle rows have no details: say what the date is ("End of Support: January 13, 2026").
                `<p>${escapeText(headers[spec.dateColumn] ?? 'Date')}: ${escapeText(clean(cells[spec.dateColumn]?.text ?? ''))}</p>`
              : feature.innerHTML,
        ...(rowDate ? { date: rowDate } : {}),
        when,
        ...(preview ? { preview } : {}),
        stage,
        tags: tag ? [tag] : [],
        platforms: [],
        ...(href ? { url: new URL(href, page.url).toString().replace(/\?branch=live$/, '') } : {}),
        ...(page.titleIsProduct ? { products: [title] } : {}),
      });
    }
  }
  return out;
}

/** The lines of a cell split at <br>: each with its text and the element (link) it came from. */
function cellLines(cell: HTMLElement): { text: string; el: HTMLElement }[] {
  return cell.innerHTML
    .split(/<br\s*\/?>/i)
    .map((part) => parse(part))
    .map((el) => ({ text: clean(el.text), el: (el.querySelector('a') as HTMLElement | null) ?? el }));
}

/** "2026-12-07 10:00 PT" → 7 Dec 2026. */
function isoDay(text: string): FuzzyDate | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})\b/.exec(text);
  return m ? dayDate(Number(m[1]), Number(m[2]), Number(m[3])) : undefined;
}

const escapeText = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** "[Windows, Web]" at the start of the text → ["Windows", "Web"]. */
function bracketList(text: string): string[] {
  const m = /^\s*\[([^\]]{2,80})\]/.exec(text);
  return m
    ? m[1]!
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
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
  const key = page.idByTitle
    ? hash(entry.title.toLowerCase())
    : (page.mode === 'heading' || page.tables?.some((t) => t.cellAnchor)) && entry.anchor
      ? entry.anchor
      : `${entry.anchor ?? ''}:${hash(entry.title.toLowerCase())}`;
  const sourceId = `${page.idPrefix ?? page.key}:${key}`;
  const descriptionHtml = sanitizeHtml(absolutize(entry.html, page.url));
  const text = htmlToText(descriptionHtml);
  const dates: ItemDates = {};
  if (entry.date && entry.when === 'retirement') dates.retirementDate = entry.date;
  else if (entry.date && entry.when === 'target') {
    if (entry.preview) dates.previewStart = entry.date;
    else dates.gaDate = entry.date;
  } else if (entry.date) {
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
    sourceUrl: entry.url ?? (entry.anchor ? `${page.url}#${entry.anchor}` : page.url),
    sourceStatus: null,
    kind: 'announcement',
    title: entry.title || summarize(text, 120),
    summary: summarize(text || entry.title),
    descriptionHtml,
    productFamily: entry.products
      ? page.titleIsProduct
        ? lifecycleFamily(entry.products[0]!, page.family)
        : pickFamily(entry.products, page.family)
      : page.family,
    products: entry.products ? [...entry.products] : [...page.products],
    stage: entry.stage,
    dates,
    ...(entry.platforms.length ? { platforms: entry.platforms } : {}),
    howToAccess: unknownAccess(),
    tags: [...new Set(entry.tags)],
    publishedAt:
      entry.date && (entry.when ?? 'announced') === 'announced'
        ? `${entry.date.value}T00:00:00.000Z`
        : new Date(0).toISOString(),
  };
}

/** A family for a product on the lifecycle pages, which span every Microsoft product. */
export function lifecycleFamily(product: string, fallback: ProductFamily): ProductFamily {
  const known = familyForProduct(product);
  if (known) return known;
  const rules: [RegExp, ProductFamily][] = [
    [/^Dynamics\b|\bDynamics (CRM|NAV|AX|GP|SL|C5)\b/i, 'Dynamics 365'],
    [/\bAdvanced Threat Analytics\b|\bDefender\b|\bBitLocker\b/i, 'Security'],
    [
      /\bSystem Center\b|\bConfiguration Manager\b|\bHyper-V\b|\bApplication Virtualization\b|\bGroup Policy\b|\bDiagnostics and Recovery\b|\bUE-V\b/i,
      'Windows',
    ],
    [
      /\bAzure\b|\bAutomanage\b|\bSQL Server\b|\bBizTalk\b|\bHost Integration Server\b|\bHPC Pack\b/i,
      'Azure',
    ],
    [
      /\b(Office|Exchange|SharePoint|Skype|Teams|Project|Visio|Outlook|Microsoft 365|Lync)\b/i,
      'Microsoft 365',
    ],
    [/\bWindows\b|\bInternet Explorer\b|\bEdge\b/i, 'Windows'],
    [/\bVisual Studio\b|\.NET\b|\bTeam Foundation\b|\bDevOps\b|\bPowerShell\b/i, 'Developer'],
  ];
  return rules.find(([re]) => re.test(product))?.[1] ?? fallback;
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
          const entries = parseLearnPage(page, rawPage.html, ctx.now);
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
export const lifecycleAdapter = learnAdapter('lifecycle', 'Microsoft Lifecycle', LIFECYCLE_PAGES);
export { learnAdapter_ as learnAdapter };
