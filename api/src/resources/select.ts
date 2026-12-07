// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import type { ResourceKind, ResourceLink } from '@radar/shared';

/** Which links are good enough to show, and how they read. Shared by the collecting job and the API. */

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Learn's search descriptions start with the page chrome: the title again, then "Summarize this
 * article for me" and "In this article". Only the text after that says something.
 */
export function tidyExcerpt(title: string, excerpt: string | undefined): string | undefined {
  if (!excerpt) return undefined;
  let text = excerpt.replace(/\b(?:Summarize this article for me|In this article)\b/gi, ' ');
  const head = title.split(/\s+[-|]\s+/)[0]!.trim();
  if (head.length > 3) text = text.replace(new RegExp(`^\\s*${escapeRe(head)}\\b`, 'i'), ' ');
  text = text.replace(/\s+/g, ' ').trim();
  return text || undefined;
}

/** A stored link as it is shown: with today's excerpt clean-up applied. */
export function presentLink(l: ResourceLink): ResourceLink {
  const { excerpt: raw, ...rest } = l;
  const excerpt = tidyExcerpt(l.title, raw);
  return excerpt ? { ...rest, excerpt } : rest;
}

/**
 * Below these similarities a hit is not about the feature. Calibrated on real searches: documentation
 * on the topic scores 0.6–0.93 while pages about something else in the same product score up to ~0.59.
 * Learn samples are found by product, so generic ones ("Teams tab with Graph toolkit") reach ~0.58 for
 * unrelated features; only samples above that are kept. Code that does something similar scores
 * 0.45–0.55, generic lists ~0.3. Off-topic blog posts and questions stay at or below ~0.5.
 */
export const MIN_SCORE: Record<ResourceKind, number> = {
  docs: 0.6,
  training: 0.6,
  sample: 0.6,
  code: 0.45,
  article: 0.55,
  qa: 0.55,
};
/** Most links kept per kind. */
export const KIND_CAPS: Record<ResourceKind, number> = {
  docs: 4,
  sample: 3,
  code: 3,
  training: 2,
  article: 3,
  qa: 3,
};

/**
 * Keeps the closest matches, at most a few per kind, best first. Two links of one kind with the same
 * title (a sample in C# and in Node.js) count once: the better match is kept.
 */
export function selectLinks(scored: ResourceLink[]): ResourceLink[] {
  const counts = new Map<ResourceKind, number>();
  const titles = new Set<string>();
  const out: ResourceLink[] = [];
  for (const l of [...scored].sort((a, b) => b.score - a.score)) {
    if (l.score < MIN_SCORE[l.kind]) continue;
    const title = `${l.kind}:${l.title.trim().toLowerCase()}`;
    if (titles.has(title)) continue;
    const n = counts.get(l.kind) ?? 0;
    if (n >= KIND_CAPS[l.kind]) continue;
    titles.add(title);
    counts.set(l.kind, n + 1);
    out.push(presentLink(l));
  }
  return out;
}
