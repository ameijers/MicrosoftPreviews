// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import {
  monthDate,
  monthNumber,
  parseFuzzyDate,
  type FuzzyDate,
  type ItemDates,
  type MappedItem,
  type Stage,
} from '@radar/shared';
import { normalizeTimestamp, odataDateTime } from '../util/dates.js';
import { htmlToText, summarize, toSafeHtml } from '../util/html.js';
import { itemId } from '../util/id.js';
import { pickFamily } from './productFamily.js';
import {
  unknownAccess,
  type FetchContext,
  type FetchResult,
  type MapContext,
  type SourceAdapter,
} from './types.js';

/** Azure Updates v2 (OData). See docs/sources.md §2. */
export const AZURE_API_URL = 'https://www.microsoft.com/releasecommunications/api/v2/azure';
export const azureItemUrl = (id: string) =>
  `https://azure.microsoft.com/updates?id=${encodeURIComponent(id)}`;
/** The service caps pages at 100 regardless of $top. */
export const AZURE_PAGE_SIZE = 100;

export interface AzureAvailability {
  ring: string; // "General Availability" | "Preview" | "Private Preview" | "Retirement" | "Effective"
  year: number;
  month: string;
}

export interface AzureRawItem {
  id: string;
  title: string;
  description: string;
  status: string | null;
  products?: string[];
  productCategories?: string[];
  tags?: string[];
  generalAvailabilityDate?: string | null;
  previewAvailabilityDate?: string | null;
  privatePreviewAvailabilityDate?: string | null;
  availabilities?: AzureAvailability[];
  created: string;
  modified: string;
  locale?: string | null;
}

interface ODataPage<T> {
  value: T[];
  '@odata.count'?: number;
  '@odata.nextLink'?: string;
}

/**
 * Stage prefix at the start of a title, tolerant of the typos seen in the data
 * ("Pulic Preview", "Generally Availble", leading spaces, lower-case "preview").
 */
const TITLE_PREFIX =
  /^\s*(?:\[[^\]]*\]\s*)?(general(?:ly)?\s+avail\w*|(?:public|pulic|publc|limited|private)\s+preview|preview|retirement|retired|retiring|announcing|announcement|update)\s*(?::|\s[-–]\s)\s*/i;

/** Retirement wording in older posts that predate the Retirement ring ("Important Notice: … Retirement …"). */
const RETIREMENT_WORDS = /\b(retir(e|es|ed|ing|ement)|end of (life|support)|deprecat\w*)\b/i;

type TitleSignal =
  'ga' | 'public-preview' | 'limited-preview' | 'private-preview' | 'retirement' | 'announcement';

export function titleSignal(title: string): TitleSignal | undefined {
  const p = title.match(TITLE_PREFIX)?.[1]?.toLowerCase().replace(/\s+/g, ' ');
  if (!p) return undefined;
  if (p.startsWith('general')) return 'ga';
  if (p.startsWith('limited')) return 'limited-preview';
  if (p.startsWith('private')) return 'private-preview';
  if (p.includes('preview')) return 'public-preview';
  if (p.startsWith('retir')) return 'retirement';
  if (p.startsWith('announc')) return 'announcement';
  return undefined;
}

/** Removes the stage prefix: the stage is shown separately, so the title can lead with the feature. */
export function cleanAzureTitle(title: string): string {
  const cleaned = title.replace(TITLE_PREFIX, '').trim();
  return cleaned || title.trim();
}

function ringDate(item: AzureRawItem, ring: string): FuzzyDate | undefined {
  const a = item.availabilities?.find((x) => x.ring?.toLowerCase() === ring.toLowerCase());
  if (!a) return undefined;
  const month = monthNumber(a.month ?? '');
  return month ? monthDate(a.year, month) : undefined;
}

/**
 * Stage, in order of reliability:
 * 1. Retirement signals (status is null for retirements; the Retirement ring / tag / title prefix carry it).
 * 2. The title prefix, which Microsoft updates when a post moves stage (status sometimes lags).
 * 3. The status field.
 */
export function azureStage(item: AzureRawItem): Stage {
  const signal = titleSignal(item.title);
  const tags = (item.tags ?? []).map((t) => t.toLowerCase());
  const hasStagePrefix = signal !== undefined && signal !== 'retirement' && signal !== 'announcement';
  if (
    signal === 'retirement' ||
    ringDate(item, 'Retirement') ||
    // A GA/preview post merely tagged "Retirements" (e.g. a migration tool) is not itself retiring.
    (tags.includes('retirements') && !hasStagePrefix)
  )
    return 'retiring';
  switch (signal) {
    case 'ga':
      return 'ga';
    case 'public-preview':
    case 'limited-preview':
      return 'public-preview';
    case 'private-preview':
      return 'private-preview';
  }
  switch (item.status?.trim().toLowerCase()) {
    case 'in development':
      return 'private-preview';
    case 'in preview':
      return 'public-preview';
    case 'launched':
      return 'ga';
  }
  // null status from here on.
  // "Announcing:" posts with an Effective date.
  if (signal === 'announcement' || ringDate(item, 'Effective')) return 'ga';
  // Legacy posts (mostly 2014–2020) have no status and no prefix; their availability dates tell the stage.
  if (RETIREMENT_WORDS.test(item.title)) return 'retiring';
  if (parseFuzzyDate(item.generalAvailabilityDate) ?? ringDate(item, 'General Availability')) return 'ga';
  if (parseFuzzyDate(item.previewAvailabilityDate) ?? ringDate(item, 'Preview')) return 'public-preview';
  if (parseFuzzyDate(item.privatePreviewAvailabilityDate) ?? ringDate(item, 'Private Preview'))
    return 'private-preview';
  return 'unknown';
}

export function azureDates(item: AzureRawItem, stage: Stage): ItemDates {
  const publicPreview = parseFuzzyDate(item.previewAvailabilityDate) ?? ringDate(item, 'Preview');
  const privatePreview =
    parseFuzzyDate(item.privatePreviewAvailabilityDate) ?? ringDate(item, 'Private Preview');
  const ga = parseFuzzyDate(item.generalAvailabilityDate) ?? ringDate(item, 'General Availability');
  const retirement = ringDate(item, 'Retirement');
  const effective = ringDate(item, 'Effective');

  const dates: ItemDates = {};
  // One preview start per item: the private date for private previews, otherwise the public one.
  const previewStart =
    stage === 'private-preview' ? (privatePreview ?? publicPreview) : (publicPreview ?? privatePreview);
  if (previewStart) dates.previewStart = previewStart;
  if (ga) dates.gaDate = ga;
  else if (effective && stage === 'ga') dates.gaDate = effective;
  if (retirement) dates.retirementDate = retirement;
  return dates;
}

export function mapAzureItem(item: AzureRawItem, ctx: MapContext): MappedItem {
  const stage = azureStage(item);
  const descriptionHtml = toSafeHtml(item.description);
  const products = (item.products ?? []).map((p) => p.trim()).filter(Boolean);
  const signal = titleSignal(item.title);
  const tags = [
    ...new Set([
      ...(item.tags ?? []),
      ...(item.productCategories ?? []),
      ...(signal === 'limited-preview' ? ['Limited preview'] : []),
    ]),
  ];
  const publishedAt =
    normalizeTimestamp(item.created) ?? normalizeTimestamp(item.modified) ?? ctx.now.toISOString();
  const isAnnouncement = stage !== 'retiring' && item.status == null;

  return {
    id: itemId('azure', item.id),
    source: 'azure',
    sourceId: item.id,
    sourceUrl: azureItemUrl(item.id),
    sourceStatus: item.status ?? null,
    kind: isAnnouncement ? 'announcement' : 'roadmap',
    title: cleanAzureTitle(item.title),
    summary: summarize(htmlToText(descriptionHtml)),
    descriptionHtml,
    productFamily: pickFamily(products, 'Azure'),
    products,
    stage,
    dates: azureDates(item, stage),
    howToAccess: unknownAccess(),
    tags,
    publishedAt,
  };
}

/** Builds a page URL on the public host (the service's nextLink points at an internal Front Door host). */
export function azurePageUrl(skip: number, since?: Date): string {
  const params = [`$top=${AZURE_PAGE_SIZE}`, `$skip=${skip}`, '$count=true'];
  if (since) {
    params.push(`$filter=${encodeURIComponent(`modified gt ${odataDateTime(since)}`)}`);
    params.push(`$orderby=${encodeURIComponent('modified desc')}`);
  } else {
    // Stable order for a full walk, so items do not shift between pages.
    params.push(`$orderby=${encodeURIComponent('created asc')}`);
  }
  return `${AZURE_API_URL}?${params.join('&')}`;
}

export const azureAdapter: SourceAdapter<AzureRawItem[]> = {
  id: 'azure',
  label: 'Azure Updates',
  incremental: true,

  async fetch(ctx: FetchContext): Promise<FetchResult<AzureRawItem[]>> {
    const maxPages = ctx.maxPages ?? 200; // ~10k items today → ~103 pages
    const items: AzureRawItem[] = [];
    let total: number | undefined;
    let requests = 0;
    for (let page = 0; page < maxPages; page++) {
      if (page > 0) await ctx.http.pause(1000);
      const res = await ctx.http.getJson<ODataPage<AzureRawItem>>(
        azurePageUrl(page * AZURE_PAGE_SIZE, ctx.since),
      );
      requests++;
      if (!res || !Array.isArray(res.value))
        throw new Error('Unexpected Azure Updates payload: missing value[]');
      total ??= res['@odata.count'];
      items.push(...res.value);
      const done = res.value.length < AZURE_PAGE_SIZE || (total !== undefined && items.length >= total);
      if (done) break;
      if (page === maxPages - 1)
        ctx.logger.warn('azure fetch hit maxPages', { maxPages, fetched: items.length, total });
    }
    // De-duplicate in case items moved between pages during the walk.
    const unique = [...new Map(items.map((i) => [i.id, i])).values()];
    ctx.logger.info('azure fetched', { count: unique.length, total, requests, incremental: !!ctx.since });
    return { raw: unique, fetchedAt: new Date().toISOString(), full: !ctx.since, requests };
  },

  map(raw, ctx) {
    const out: MappedItem[] = [];
    for (const item of raw) {
      try {
        out.push(mapAzureItem(item, ctx));
      } catch (err) {
        ctx.logger?.warn('azure item skipped', { id: item?.id, error: (err as Error).message });
      }
    }
    return out;
  },
};
