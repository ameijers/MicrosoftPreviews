// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import type {
  AccessInfo,
  AccessMethod,
  Link,
  MappedItem,
  ProductFamily,
  SourceId,
  Stage,
} from '@radar/shared';
import { htmlToText } from '../util/html.js';
import programs from './programs.json' with { type: 'json' };

export interface AccessRule {
  id: string;
  match: {
    sources?: SourceId[];
    families?: ProductFamily[];
    stages?: Stage[];
    /** Case-insensitive regexes against each product name. */
    productsAny?: string[];
    /** Exact (case-insensitive) tag names. */
    tagsAny?: string[];
    platformsAny?: string[];
    /** Case-insensitive regexes against title + summary. */
    textAny?: string[];
  };
  access: { method: AccessMethod; steps: string[]; links: Link[]; requirements?: string[] };
}

interface CompiledRule extends AccessRule {
  products?: RegExp[];
  text?: RegExp[];
}

export function compileRules(rules: AccessRule[]): CompiledRule[] {
  return rules.map((r) => ({
    ...r,
    ...(r.match.productsAny ? { products: r.match.productsAny.map((p) => new RegExp(p, 'i')) } : {}),
    ...(r.match.textAny ? { text: r.match.textAny.map((p) => new RegExp(p, 'i')) } : {}),
  }));
}

const lower = (xs: string[] | undefined) => (xs ?? []).map((x) => x.toLowerCase());

function matches(rule: CompiledRule, item: MappedItem): boolean {
  const m = rule.match;
  if (m.sources && !m.sources.includes(item.source)) return false;
  if (m.families && !m.families.includes(item.productFamily)) return false;
  if (m.stages && !m.stages.includes(item.stage)) return false;
  if (rule.products && !item.products.some((p) => rule.products!.some((re) => re.test(p)))) return false;
  if (m.tagsAny) {
    const tags = lower(item.tags);
    if (!lower(m.tagsAny).some((t) => tags.includes(t))) return false;
  }
  if (m.platformsAny) {
    const platforms = lower(item.platforms);
    if (!lower(m.platformsAny).some((p) => platforms.includes(p))) return false;
  }
  if (rule.text) {
    const text = `${item.title} ${item.summary}`;
    if (!rule.text.some((re) => re.test(text))) return false;
  }
  return true;
}

const PREVIEW_STAGES: Stage[] = ['planned', 'private-preview', 'public-preview'];
const SIGNUP_TEXT =
  /\b(sign[\s-]?up|register|nominat\w*|apply|join the (waitlist|preview)|request access|enrol+)\b/i;
const SIGNUP_URL =
  /forms\.(office|microsoft|cloud\.microsoft)\.com|aka\.ms\/[^\s"]*(signup|sign-up|preview|nominat|register|waitlist)/i;

/** A sign-up form linked from the item's own text: the most specific access info there is. */
export function accessFromSource(item: MappedItem): AccessInfo | undefined {
  if (!PREVIEW_STAGES.includes(item.stage)) return undefined;
  const links: Link[] = [];
  const re = /<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  for (const m of item.descriptionHtml.matchAll(re)) {
    const url = m[1]!.replace(/&amp;/g, '&');
    const label = htmlToText(m[2] ?? '').trim();
    if (SIGNUP_URL.test(url) || SIGNUP_TEXT.test(label)) links.push({ label: label || 'Sign up', url });
  }
  if (links.length === 0) return undefined;
  return {
    method: 'signup-form',
    steps: ['Sign up using the form linked in the announcement.'],
    links: links.slice(0, 3),
    confidence: 'from-source',
  };
}

const DEFAULT_RULES = compileRules(programs.rules as AccessRule[]);

/**
 * Fills in howToAccess: a sign-up link from the source text if there is one, otherwise the first matching
 * programs.json rule. Items whose adapter already set access info from the source are left alone.
 */
export function applyAccessRules(items: MappedItem[], rules: CompiledRule[] = DEFAULT_RULES): MappedItem[] {
  return items.map((item) => {
    if (item.howToAccess.confidence === 'from-source') return item;
    const fromSource = accessFromSource(item);
    if (fromSource) return { ...item, howToAccess: fromSource };
    const rule = rules.find((r) => matches(r, item));
    if (!rule) return item;
    return {
      ...item,
      howToAccess: {
        method: rule.access.method,
        steps: [...rule.access.steps],
        links: rule.access.links.map((l) => ({ ...l })),
        ...(rule.access.requirements ? { requirements: [...rule.access.requirements] } : {}),
        confidence: 'rule-based',
      },
    };
  });
}
