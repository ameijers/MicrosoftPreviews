// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { createHash } from 'node:crypto';
import type { ChangeEvent, MappedItem, SourceId } from '@radar/shared';
import { familyForProduct } from '../adapters/productFamily.js';

/**
 * Sources whose family is picked by the product-name rules, with "Microsoft 365" as the default when no
 * rule matches. A new product there that matches no rule may belong in another family.
 */
const RULE_BASED_FAMILY: ReadonlySet<SourceId> = new Set(['m365', 'message-center']);

export const productKey = (name: string) => name.trim().toLowerCase();

/**
 * Finds product names that have never been seen before (in any source or family) and returns one
 * "new-product" change event per name. `known` is updated in place, so a name is only reported once.
 * The event id is deterministic, so a re-run can't create duplicates.
 */
export function detectNewProducts(
  items: MappedItem[],
  known: Set<string>,
  ctx: { at: string; source: SourceId; record: boolean },
): ChangeEvent[] {
  const events: ChangeEvent[] = [];
  for (const item of items) {
    for (const name of item.products) {
      const key = productKey(name);
      if (!key || known.has(key)) continue;
      known.add(key);
      if (!ctx.record) continue;
      const familyByFallback = RULE_BASED_FAMILY.has(ctx.source) && familyForProduct(name) === undefined;
      events.push({
        id: `new-product:${createHash('sha1').update(key).digest('hex').slice(0, 16)}`,
        itemId: item.id,
        at: ctx.at,
        type: 'new-product',
        field: 'products',
        from: null,
        to: name.trim(),
        title: item.title,
        source: ctx.source,
        productFamily: item.productFamily,
        products: [name.trim()],
        stage: item.stage,
        ...(familyByFallback ? { familyByFallback: true } : {}),
      });
    }
  }
  return events;
}
