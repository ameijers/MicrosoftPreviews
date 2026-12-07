// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { marked } from 'marked';
import { parseFuzzyDate, type FuzzyDate, type ItemDates, type MappedItem, type Stage } from '@radar/shared';
import { itemId } from '../util/id.js';
import { htmlToText, sanitizeHtml, summarize } from '../util/html.js';
import knownProducts from './fabric-products.json' with { type: 'json' };
import type { FetchContext, FetchResult, MapContext, SourceAdapter } from './types.js';
import { unknownAccess } from './types.js';

/**
 * Fabric roadmap (roadmap.fabric.microsoft.com), an undocumented Power Pages portal: the product list is
 * inlined in the home page, and each product's items come from /fabric-json/?productId=. The JSON is not
 * always valid (raw control characters, Markdown escapes like "\_"), so it is repaired before parsing.
 * Each row is one release event; preview and GA rows of the same feature are merged into one item.
 */
export const FABRIC_HOME = 'https://roadmap.fabric.microsoft.com/';
export const fabricItemsUrl = (productId: string) =>
  `https://roadmap.fabric.microsoft.com/fabric-json/?productId=${encodeURIComponent(productId)}`;

export interface FabricProduct {
  id: string;
  name: string;
  queryString: string;
}

export interface FabricRow {
  ReleaseItemID: string;
  FeatureName: string;
  FeatureDescription?: string;
  ReleaseDate?: string;
  ReleaseType?: string;
  ReleaseStatus?: string;
  ReleaseSemester?: string;
  ProductID: string;
  ProductName: string;
}

export interface FabricRaw {
  products: FabricProduct[];
  rows: FabricRow[];
}

/** Used when the product list can't be read from the home page (layout change). Captured 2026-12-05. */
export const KNOWN_FABRIC_PRODUCTS: FabricProduct[] = knownProducts;

const CONTROL_CHARS = new RegExp(`[${String.fromCharCode(0)}-${String.fromCharCode(31)}]`, 'g');

/** Repairs the portal's almost-JSON: control characters inside strings and invalid escapes. */
export function parseFabricJson(text: string): { results: FabricRow[] } {
  const repaired = text.replace(CONTROL_CHARS, ' ').replace(/\\(?!["\\/bfnrtu])/g, '');
  return JSON.parse(repaired) as { results: FabricRow[] };
}

/** `ProductFamily.id = "…"; ProductFamily.name = "…"; ProductFamily.queryString = "…";` in the home page. */
export function parseFabricProducts(html: string): FabricProduct[] {
  const out: FabricProduct[] = [];
  const re =
    /ProductFamily\.id\s*=\s*"([^"]+)";\s*ProductFamily\.name\s*=\s*"([^"]+)";\s*ProductFamily\.queryString\s*=\s*"([^"]*)"/g;
  for (const m of html.matchAll(re)) out.push({ id: m[1]!, name: m[2]!, queryString: m[3]! });
  return out;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(preview\)|\bpreview\b|\(ga\)/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const isGa = (r: FabricRow) => /general availability/i.test(r.ReleaseType ?? '');
const shipped = (r: FabricRow) => /shipped/i.test(r.ReleaseStatus ?? '');

export function fabricStage(preview: FabricRow | undefined, ga: FabricRow | undefined): Stage {
  if (ga && shipped(ga)) return 'ga';
  if (preview && shipped(preview)) return 'public-preview';
  // A planned row stays planned even when its quarter has started: the source only says "Shipped" or not.
  return 'planned';
}

/** Merges the rows of one feature (same product + normalised name) into one item. */
export function mapFabricFeature(rows: FabricRow[], products: FabricProduct[]): MappedItem {
  const preview = rows.find((r) => !isGa(r));
  const ga = rows.find(isGa);
  const primary = preview ?? ga ?? rows[0]!;
  const stage = fabricStage(preview, ga);
  const dates: ItemDates = {};
  const pd: FuzzyDate | undefined = parseFuzzyDate(preview?.ReleaseDate);
  const gd: FuzzyDate | undefined = parseFuzzyDate(ga?.ReleaseDate);
  if (pd) dates.previewStart = pd;
  if (gd) dates.gaDate = gd;

  const product = products.find((p) => p.id === primary.ProductID);
  const markdown =
    (ga?.FeatureDescription?.length ?? 0) > (preview?.FeatureDescription?.length ?? 0)
      ? ga!.FeatureDescription!
      : (primary.FeatureDescription ?? '');
  const descriptionHtml = sanitizeHtml(marked.parse(markdown, { async: false, gfm: true }));
  const sourceId = `${primary.ProductID}:${norm(primary.FeatureName)}`;

  return {
    id: itemId('fabric', sourceId),
    source: 'fabric',
    sourceId,
    sourceUrl: product
      ? `${FABRIC_HOME}?product=${encodeURIComponent(product.queryString)}&releaseItem=${encodeURIComponent(primary.ReleaseItemID)}`
      : FABRIC_HOME,
    sourceStatus: rows.map((r) => `${r.ReleaseType ?? '?'}: ${r.ReleaseStatus ?? '?'}`).join('; '),
    kind: 'roadmap',
    title: primary.FeatureName.trim(),
    summary: summarize(htmlToText(descriptionHtml)),
    descriptionHtml,
    productFamily: 'Fabric',
    products: [primary.ProductName.trim()],
    stage,
    dates,
    howToAccess: unknownAccess(),
    tags: [...new Set(rows.map((r) => r.ReleaseSemester?.trim()).filter((s): s is string => Boolean(s)))],
    publishedAt: new Date(0).toISOString(),
  };
}

export const fabricAdapter: SourceAdapter<FabricRaw> = {
  id: 'fabric',
  label: 'Fabric roadmap',
  incremental: false,
  async fetch(ctx: FetchContext): Promise<FetchResult<FabricRaw>> {
    let requests = 1;
    let products = parseFabricProducts((await ctx.http.getText(FABRIC_HOME)).text);
    if (products.length === 0) {
      ctx.logger.warn('fabric: no products found on the home page; layout changed?');
      products = KNOWN_FABRIC_PRODUCTS;
    }
    if (products.length === 0) throw new Error('Fabric roadmap: product list not found');
    const rows: FabricRow[] = [];
    let failed = 0;
    for (const product of products) {
      await ctx.http.pause(1000);
      requests++;
      try {
        const res = await ctx.http.getText(fabricItemsUrl(product.id));
        rows.push(...parseFabricJson(res.text).results);
      } catch (e) {
        failed++;
        ctx.logger.warn('fabric product failed', { product: product.name, error: String(e) });
      }
    }
    if (failed === products.length) throw new Error('Fabric roadmap: every product request failed');
    return { raw: { products, rows }, fetchedAt: new Date().toISOString(), full: failed === 0, requests };
  },
  map(raw: FabricRaw, ctx: MapContext): MappedItem[] {
    const groups = new Map<string, FabricRow[]>();
    for (const row of raw.rows) {
      if (!row.FeatureName || !row.ProductID) continue;
      const key = `${row.ProductID}:${norm(row.FeatureName)}`;
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }
    const out: MappedItem[] = [];
    for (const rows of groups.values()) {
      try {
        out.push(mapFabricFeature(rows, raw.products));
      } catch (e) {
        ctx.logger?.warn('fabric item could not be mapped', { id: rows[0]?.ReleaseItemID, error: String(e) });
      }
    }
    return out;
  },
};
