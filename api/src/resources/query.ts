// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { NO_PRODUCT, trimProductPrefix, type ItemSummary } from '@radar/shared';

/** What a feature is searched for: a cleaned-up title, its main words, and its product. */
export interface SearchTerms {
  /** The title without product prefix, stage words, brackets and dates. */
  phrase: string;
  /** The title's significant words, in order (at most 6). */
  keywords: string[];
  /** Main product, e.g. "Microsoft Teams" (absent for family-wide items). */
  product?: string;
  /** The product without a leading "Microsoft", e.g. "Teams", "Azure Functions". */
  productShort?: string;
}

const MONTHS =
  'january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec';

/** Stage and release wording that says nothing about what the feature is. */
const NOISE: RegExp[] = [
  /\[[^\]]*\]/g,
  /\([^)]*\)/g,
  /\b(?:public|private)\s+preview\b/gi,
  /\bgeneral(?:ly)?\s+availab(?:le|ility)\b/gi,
  /\bnow\s+(?:in\s+)?(?:available|supported)\b/gi,
  /\bin\s+preview\b/gi,
  /\b(?:retire|retires|retired|retirement|retiring)\b/gi,
  /\b(?:announcing|announced|introducing)\b/gi,
  new RegExp(`\\b(?:(?:early|mid|late)[- ])?(?:${MONTHS})\\.?\\s+\\d{4}\\b`, 'gi'),
  /\b(?:q[1-4]\s+)?(?:cy|fy)?20\d\d\b/gi,
  /\bGA\b/g,
];

const STOP = new Set(
  `a an and are as at be by can for from has have in into is it its of on or that the this to will with
  you your via new now available support supports supported feature features using use ability able
  add adds added enhanced improved improvements improvement experience experiences option options
  capability capabilities update updates updated preview public private general availability release
  released based across within without when more also users user other get gets allow allows enable
  enables enabled introduce introduces version versions customers organizations admins admin`
    .split(/\s+/)
    .filter(Boolean),
);

const clean = (s: string) =>
  s
    .replace(/[–—|;"“”]+/g, ' ')
    // Commas separate words, except inside a number ("100,000").
    .replace(/,(?!\d)|(?<!\d),/g, ' ')
    .replace(/\s[-:]\s/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export function searchTerms(item: Pick<ItemSummary, 'title' | 'products'>): SearchTerms {
  const product = item.products
    .find((p) => p !== NO_PRODUCT)
    ?.replace(/\s*\([^)]*\)\s*/g, ' ')
    .trim();
  let title = item.title;
  for (const p of item.products) {
    const t = trimProductPrefix(title, p);
    if (t !== title) {
      title = t;
      break;
    }
  }
  // "Dynamics 365 Sales: Lead management - …": the part before the colon is a product name.
  const colon = /^[^:]{2,60}:\s+(.{8,})$/.exec(title);
  if (colon) title = colon[1]!;
  for (const re of NOISE) title = title.replace(re, ' ');
  const phrase = clean(title);

  const keywords: string[] = [];
  for (const raw of phrase.split(/\s+/)) {
    const w = raw.replace(/^[^\p{L}\p{N}#.+]+|[^\p{L}\p{N}#+]+$/gu, '');
    if (w.length < 2 || STOP.has(w.toLowerCase())) continue;
    if (!keywords.some((k) => k.toLowerCase() === w.toLowerCase())) keywords.push(w);
    if (keywords.length === 6) break;
  }

  // "Microsoft Teams" → "Teams", but "Microsoft 365 admin center" keeps its name.
  const productShort = product?.replace(/^Microsoft\s+(?!\d)/i, '').trim();
  return {
    phrase: phrase || clean(item.title),
    keywords,
    ...(product ? { product } : {}),
    ...(productShort ? { productShort } : {}),
  };
}

/** The phrase plus the product name, unless the phrase already says it. */
export function withProduct(t: SearchTerms, words: string): string {
  const p = t.productShort;
  return p && !words.toLowerCase().includes(p.toLowerCase()) ? `${words} ${p}` : words;
}
