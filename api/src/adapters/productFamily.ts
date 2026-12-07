// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import type { ProductFamily } from '@radar/shared';

/**
 * Product-name rules that assign a family regardless of which source an item came from, so a product
 * (e.g. "Microsoft Purview") lands in the same place in the product tree whether it came from the
 * Copilot Roadmap, Azure Updates or Learn. First match wins.
 */
const RULES: [RegExp, ProductFamily][] = [
  [/^Dynamics 365\b|^Microsoft Contact Center Intelligence$|^Microsoft Dynamics/i, 'Dynamics 365'],
  [
    /^Power (Apps|Automate|Pages|Virtual Agents)\b|^Microsoft Dataverse$|^(Microsoft )?Copilot Studio$|^Microsoft Power Platform\b|^AI Builder$/i,
    'Power Platform',
  ],
  [/^(Microsoft )?(Fabric|Power BI)\b|^OneLake$/i, 'Fabric'],
  [
    /^Microsoft (Purview|Entra|Intune|Sentinel|Defender|Information Protection|Security Copilot)\b|^Microsoft 365 Defender$|^Microsoft Defender\b|^Azure Active Directory\b/i,
    'Security',
  ],
  [/^(Microsoft )?Edge$|^Windows\b|^Microsoft Edge\b/i, 'Windows'],
  [/^GitHub\b|^Visual Studio\b|^\.NET\b/i, 'Developer'],
];

/** Family for one product name, or undefined when no rule matches (caller decides the default). */
export function familyForProduct(product: string): ProductFamily | undefined {
  const p = product.trim();
  for (const [re, family] of RULES) if (re.test(p)) return family;
  return undefined;
}

/**
 * Picks one family for an item (Cosmos partitions by family, so it must be exactly one).
 * 1. If the title starts with "<Product>:" and that product has a rule, use it.
 * 2. Otherwise a majority vote over the item's products (unmatched products count for `fallback`).
 * 3. Ties go to the family of the first listed product.
 */
export function pickFamily(products: string[], fallback: ProductFamily, title?: string): ProductFamily {
  const prefix = title?.match(/^([^:]{2,80}):/)?.[1];
  if (prefix) {
    const f = familyForProduct(prefix);
    if (f) return f;
  }
  if (products.length === 0) return fallback;
  const votes = new Map<ProductFamily, number>();
  const families = products.map((p) => familyForProduct(p) ?? fallback);
  for (const f of families) votes.set(f, (votes.get(f) ?? 0) + 1);
  const max = Math.max(...votes.values());
  return families.find((f) => votes.get(f) === max)!;
}
