// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { areasOf } from './areas.js';
import { itemSpan, spanOverlaps } from './span.js';
import type { AccessMethod, ItemSummary, PreviewItem, ProductFamily, SourceId, Stage } from './types.js';

/** Products without a product name are grouped under this label in the picker. */
export const NO_PRODUCT = '(general)';

/**
 * A product picker selection key: a whole family ("Azure") or one product in it ("Azure::Azure Monitor").
 */
export type SelectionKey = string;
export const productKey = (family: ProductFamily, product: string): SelectionKey => `${family}::${product}`;

export interface ItemFilter {
  /** Family or family::product keys. Empty or missing = everything. */
  selection?: SelectionKey[];
  stages?: Stage[];
  sources?: SourceId[];
  kinds?: PreviewItem['kind'][];
  accessMethods?: AccessMethod[];
  clouds?: string[];
  /** Free text, matched case-insensitively against title, products and tags. */
  q?: string;
  /** ISO date window; items whose span overlaps it. */
  from?: string;
  to?: string;
  /** Keep items that have no dates at all (they can't be drawn but are listed in the table). */
  includeUndated?: boolean;
}

export function productsOf(item: Pick<ItemSummary, 'products'>): string[] {
  return item.products.length > 0 ? item.products : [NO_PRODUCT];
}

function matchesSelection(item: ItemSummary, selection: SelectionKey[]): boolean {
  if (selection.length === 0) return true;
  const set = new Set(selection);
  if (set.has(item.productFamily)) return true;
  return productsOf(item).some((p) => set.has(productKey(item.productFamily, p)));
}

export function matchesFilter(item: ItemSummary, f: ItemFilter): boolean {
  if (f.selection && !matchesSelection(item, f.selection)) return false;
  if (f.stages?.length && !f.stages.includes(item.stage)) return false;
  if (f.sources?.length && !f.sources.includes(item.source)) return false;
  if (f.kinds?.length && !f.kinds.includes(item.kind)) return false;
  if (f.accessMethods?.length && !f.accessMethods.includes(item.accessMethod)) return false;
  if (f.clouds?.length && !(item.clouds ?? []).some((c) => f.clouds!.includes(c))) return false;
  if (f.q) {
    const words = f.q.toLowerCase().split(/\s+/).filter(Boolean);
    const hay = [item.title, item.productFamily, ...item.products, ...item.tags].join(' ').toLowerCase();
    if (!words.every((w) => hay.includes(w))) return false;
  }
  if (f.from || f.to) {
    const span = itemSpan(item);
    if (!span) return f.includeUndated ?? false;
    if (!spanOverlaps(span, f.from, f.to)) return false;
  }
  return true;
}

export function toSummary(item: PreviewItem): ItemSummary {
  const areas = areasOf(item);
  return {
    id: item.id,
    source: item.source,
    sourceUrl: item.sourceUrl,
    kind: item.kind,
    title: item.title,
    productFamily: item.productFamily,
    products: item.products,
    stage: item.stage,
    dates: item.dates,
    ...(item.clouds ? { clouds: item.clouds } : {}),
    tags: item.tags,
    accessMethod: item.howToAccess.method,
    publishedAt: item.publishedAt,
    lastModified: item.lastModified,
    ...(areas.length ? { areas } : {}),
  };
}
