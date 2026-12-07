// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import {
  fuzzyDateHasStarted,
  parseFuzzyDate,
  type ItemDates,
  type MappedItem,
  type Stage,
} from '@radar/shared';
import { normalizeTimestamp, odataDateTime } from '../util/dates.js';
import { htmlToText, splitUrls, summarize, toSafeHtml } from '../util/html.js';
import { itemId } from '../util/id.js';
import { pickFamily } from './productFamily.js';
import {
  unknownAccess,
  type FetchContext,
  type FetchResult,
  type MapContext,
  type SourceAdapter,
} from './types.js';

/** Microsoft Copilot Roadmap (formerly the Microsoft 365 / AI at Work roadmap). See docs/sources.md §1. */
export const M365_API_URL = 'https://www.microsoft.com/releasecommunications/api/v1/m365';
export const m365ItemUrl = (id: number | string) =>
  `https://www.microsoft.com/microsoft-365/roadmap?id=${id}`;

interface Tag {
  tagName: string;
}

export interface M365RawItem {
  id: number;
  title: string;
  description: string;
  moreInfoLink: string | null;
  /** GA / target date, "<Month> CY<yyyy>". */
  publicDisclosureAvailabilityDate: string;
  /** "" or "<Month> CY<yyyy>". */
  publicPreviewDate: string;
  created: string;
  modified: string;
  status: string;
  publicRoadmapStatus?: string;
  locale?: string | null;
  tags?: Tag[];
  tagsContainer?: {
    products?: Tag[];
    cloudInstances?: Tag[];
    releasePhase?: Tag[];
    platforms?: Tag[];
  };
}

const names = (tags: Tag[] | undefined) => (tags ?? []).map((t) => t.tagName.trim()).filter(Boolean);

const CLOUD_NAMES: Record<string, string> = { 'Worldwide (Standard Multi-Tenant)': 'Worldwide' };

export function m365Stage(item: M365RawItem, preview: ItemDates['previewStart'], now: Date): Stage {
  const phases = names(item.tagsContainer?.releasePhase);
  switch (item.status?.trim().toLowerCase()) {
    case 'cancelled':
      return 'cancelled';
    case 'rolling out':
      return 'rolling-out';
    case 'launched':
      // A handful of items are "Launched" with only a Preview release phase: the preview launched.
      return phases.includes('Preview') && !phases.includes('General Availability') ? 'public-preview' : 'ga';
    case 'in development':
      return preview && fuzzyDateHasStarted(preview, now) ? 'public-preview' : 'planned';
    default:
      return 'unknown';
  }
}

export function mapM365Item(item: M365RawItem, ctx: MapContext): MappedItem {
  const previewStart = parseFuzzyDate(item.publicPreviewDate);
  const target = parseFuzzyDate(item.publicDisclosureAvailabilityDate);
  const stage = m365Stage(item, previewStart, ctx.now);

  const dates: ItemDates = {};
  if (previewStart) dates.previewStart = previewStart;
  if (target) {
    // The roadmap's single target date is GA for GA-bound items, and the rollout start while rolling out.
    if (stage === 'rolling-out') dates.rolloutStart = target;
    dates.gaDate = target;
  }

  const products = names(item.tagsContainer?.products);
  const descriptionHtml = toSafeHtml(item.description);
  const sourceId = String(item.id);
  const moreInfoLinks = splitUrls(item.moreInfoLink).map((url) => ({ label: 'More information', url }));
  const publishedAt =
    normalizeTimestamp(item.created) ?? normalizeTimestamp(item.modified) ?? ctx.now.toISOString();
  const clouds = names(item.tagsContainer?.cloudInstances).map((c) => CLOUD_NAMES[c] ?? c);
  const platforms = names(item.tagsContainer?.platforms);

  return {
    id: itemId('m365', sourceId),
    source: 'm365',
    sourceId,
    sourceUrl: m365ItemUrl(item.id),
    sourceStatus: item.status ?? null,
    kind: 'roadmap',
    title: item.title.trim(),
    summary: summarize(htmlToText(descriptionHtml)),
    descriptionHtml,
    ...(moreInfoLinks.length ? { moreInfoLinks } : {}),
    productFamily: pickFamily(products, 'Microsoft 365', item.title),
    products,
    stage,
    dates,
    ...(clouds.length ? { clouds } : {}),
    ...(platforms.length ? { platforms } : {}),
    howToAccess: unknownAccess(),
    tags: [...new Set(names(item.tagsContainer?.releasePhase))],
    publishedAt,
  };
}

export const m365Adapter: SourceAdapter<M365RawItem[]> = {
  id: 'm365',
  label: 'Microsoft Copilot Roadmap',
  incremental: true,

  async fetch(ctx: FetchContext): Promise<FetchResult<M365RawItem[]>> {
    // No paging: the endpoint returns every item as a plain array. `$filter` on `modified` works for
    // incremental runs; there is no ETag/Last-Modified to make a conditional request with.
    const url = ctx.since
      ? `${M365_API_URL}?$filter=${encodeURIComponent(`modified gt ${odataDateTime(ctx.since)}`)}`
      : M365_API_URL;
    const raw = await ctx.http.getJson<unknown>(url);
    if (!Array.isArray(raw)) throw new Error(`Unexpected M365 roadmap payload: expected an array`);
    ctx.logger.info('m365 fetched', { count: raw.length, incremental: !!ctx.since });
    return { raw: raw as M365RawItem[], fetchedAt: new Date().toISOString(), full: !ctx.since, requests: 1 };
  },

  map(raw, ctx) {
    const out: MappedItem[] = [];
    for (const item of raw) {
      try {
        out.push(mapM365Item(item, ctx));
      } catch (err) {
        ctx.logger?.warn('m365 item skipped', { id: item?.id, error: (err as Error).message });
      }
    }
    return out;
  },
};
