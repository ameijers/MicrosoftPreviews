// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { trimProductPrefix } from './milestone.js';
import type { ItemSummary, RelationKind } from './types.js';

/**
 * Two very similar items are taken to be the same feature when they come from different sources
 * (a roadmap item and its Learn page), or when one source lists the same title under two products
 * ("Outlook: Summarize email…" and "Microsoft Copilot (Microsoft 365): Summarize email…").
 * Measured on the real data: within one source, items above this score are usually successive
 * updates of one product (OS 22.04 / 23.02), not the same feature, so the score alone is not enough.
 */
export const SAME_FEATURE_SCORE = 0.85;

type Titled = Pick<ItemSummary, 'source' | 'title' | 'products'>;

function bareTitle(item: Titled): string {
  let title = item.title;
  for (const p of item.products) {
    const t = trimProductPrefix(title, p);
    if (t !== title) {
      title = t;
      break;
    }
  }
  // "Product: Feature" with a product name the item does not list.
  const m = /^[^:]{3,60}:\s+(.{8,})$/.exec(title);
  return (m ? m[1]! : title).toLowerCase().replace(/\s+/g, ' ').trim();
}

export function similarityKind(a: Titled, b: Titled, score: number): Exclude<RelationKind, 'shared-product'> {
  if (score < SAME_FEATURE_SCORE) return 'similar';
  if (a.source !== b.source) return 'same-feature';
  return bareTitle(a) === bareTitle(b) ? 'same-feature' : 'similar';
}
