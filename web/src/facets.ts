// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import {
  areaLabel,
  NO_PRODUCT,
  OTHER_AREA,
  PRODUCT_FAMILIES,
  productKey,
  type ItemSummary,
  type ProductFamily,
  type ResourceKind,
  type Stage,
} from '@radar/shared';

/**
 * Three-state facets (design/DESIGN.md §2): a value is included (1), excluded (-1) or not set.
 * Within a group an excluded value always hides the item; if anything is included, only items with an
 * included value pass; otherwise everything passes. Groups combine with AND.
 */
export type Tri = 1 | -1;
export type FacetGroup = Record<string, Tri>;

export function passes(group: FacetGroup, values: string | readonly string[]): boolean {
  const vs = typeof values === 'string' ? [values] : values;
  if (vs.some((v) => group[v] === -1)) return false;
  const included = Object.values(group).includes(1);
  return !included || vs.some((v) => group[v] === 1);
}

/** neutral → included → excluded → neutral */
export function cycle(group: FacetGroup, value: string): FacetGroup {
  const next = { ...group };
  const cur = group[value];
  if (cur === undefined) next[value] = 1;
  else if (cur === 1) next[value] = -1;
  else delete next[value];
  return next;
}

export function setValue(group: FacetGroup, value: string, to: Tri | 0): FacetGroup {
  const next = { ...group };
  if (to === 0) delete next[value];
  else next[value] = to;
  return next;
}

export const isEmpty = (g: FacetGroup) => Object.keys(g).length === 0;

/** Lifecycle values in the order the rail lists them. */
export const LIFECYCLE: { id: Stage; label: string }[] = [
  { id: 'planned', label: 'Planned' },
  { id: 'private-preview', label: 'Private preview' },
  { id: 'public-preview', label: 'Public preview' },
  { id: 'rolling-out', label: 'Rolling out' },
  { id: 'ga', label: 'Generally available' },
  { id: 'retiring', label: 'Retiring' },
];
/** Plain-language explanations of each status and its shape, for the bubbles on legends and filters. */
export const STAGE_TIP: Partial<Record<Stage, string>> = {
  planned: 'Dashed grey circle: announced or in development. Nobody can use it yet.',
  'private-preview': 'Dashed purple circle: a few invited customers can try it. Not open to everyone.',
  'public-preview':
    'Half-filled orange circle: anyone can try it, but it is not finished. Not for everyday work yet.',
  'rolling-out':
    'Three-quarters blue circle: being switched on for organisations now. It may not have reached yours yet.',
  ga: 'Filled blue circle: finished and supported. Safe for everyday work.',
  retiring: 'Crossed grey circle: Microsoft will remove or stop supporting it on this date.',
};

export const LIFECYCLE_LABEL = Object.fromEntries(LIFECYCLE.map((s) => [s.id, s.label])) as Record<
  Stage,
  string
>;

/**
 * Clouds (tenant types) as the Microsoft 365 roadmap names them; "Worldwide" is the commercial cloud.
 * Other sources don't say, so their features are "none" (shown as "Not stated").
 */
export const CLOUD_NONE = 'none';
export const CLOUDS: { id: string; label: string }[] = [
  { id: 'Worldwide', label: 'Commercial' },
  { id: 'GCC', label: 'GCC' },
  { id: 'GCC High', label: 'GCC High' },
  { id: 'DoD', label: 'DoD' },
  { id: CLOUD_NONE, label: 'Not stated' },
];
export const CLOUD_LABEL: Record<string, string> = Object.fromEntries(CLOUDS.map((c) => [c.id, c.label]));
export const cloudValues = (item: Pick<ItemSummary, 'clouds'>): readonly string[] =>
  item.clouds?.length ? item.clouds : [CLOUD_NONE];

/** The groups a facet count can leave out (its own). */
export type Skip = 'st' | 'fam' | 'cl';

/** Product families in the design's order. */
export const FAMILY_ORDER: ProductFamily[] = [
  'Azure',
  'Microsoft 365',
  'Power Platform',
  'Dynamics 365',
  'Security',
  'Fabric',
  'Windows',
  'Developer',
];
// Any family added later still shows, at the end.
for (const f of PRODUCT_FAMILIES) if (!FAMILY_ORDER.includes(f)) FAMILY_ORDER.push(f);

/**
 * The family group holds families ("Azure"), products ("Azure::Azure Monitor") and areas of large products
 * ("Microsoft 365::Microsoft Teams::calling").
 */
export function familyValues(item: Pick<ItemSummary, 'productFamily' | 'products' | 'areas'>): string[] {
  const products = item.products.length ? item.products : [NO_PRODUCT];
  return [
    item.productFamily,
    ...products.map((p) => productKey(item.productFamily, p)),
    ...(item.areas ?? []).map((a) => productKey(item.productFamily, a)),
  ];
}

/** How deep a family-group key goes: 0 a family, 1 a product, 2 an area. */
export const famDepth = (key: string) => key.split('::').length - 1;

/** "Microsoft 365::Microsoft Teams::calling" → "Microsoft 365::Microsoft Teams". */
export const parentKey = (key: string) => key.slice(0, key.lastIndexOf('::'));

/** A family-group key as the rail and the chips show it. */
export function famKeyLabel(key: string, withProduct = true): string {
  const [family, product, area] = key.split('::');
  if (area !== undefined && product !== undefined) {
    const label = areaLabel(product, area);
    return withProduct && area !== OTHER_AREA ? `${shortProduct(product)} · ${label}` : label;
  }
  if (product !== undefined) return product === NO_PRODUCT ? `${family} (general)` : product;
  return family ?? key;
}

/** "Microsoft Teams" → "Teams", "Microsoft Copilot (Microsoft 365)" → "Copilot". */
export const shortProduct = (p: string) => p.replace(/^Microsoft /, '').replace(/ \(.*\)$/, '');

/**
 * Related content types. The design has five; we collect no videos, so that one is left out. Our
 * link kinds map onto the rest.
 */
export type RelType = 'docs' | 'blog' | 'code' | 'community';
export const REL_TYPES: { id: RelType; label: string; tab: string; tag: string; kinds: ResourceKind[] }[] = [
  { id: 'docs', label: 'Microsoft Learn docs', tab: 'Docs', tag: 'DOCS', kinds: ['docs', 'training'] },
  { id: 'blog', label: 'Blogs & announcements', tab: 'Blogs', tag: 'BLOG', kinds: ['article'] },
  { id: 'code', label: 'Code samples', tab: 'Code', tag: 'CODE', kinds: ['sample', 'code'] },
  { id: 'community', label: 'Community & third-party', tab: 'Community', tag: 'POST', kinds: ['qa'] },
];
const BY_KIND = new Map(REL_TYPES.flatMap((t) => t.kinds.map((k) => [k, t.id] as const)));
export const relTypeOf = (kind: ResourceKind): RelType => BY_KIND.get(kind) ?? 'docs';

/** The host of a link, without "www.", as shown and as hidden. */
export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return url;
  }
}
