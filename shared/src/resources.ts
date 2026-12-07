// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import type { ItemSummary, ResourceKind, ResourceProviderId, Stage } from './types.js';

/**
 * "Learn more" links are collected for active items only (planned, in preview or rolling out) with a
 * date in the last 12 months, so old, unchanged previews don't fill the page with stale material.
 */
export const RESOURCE_STAGES: readonly Stage[] = [
  'planned',
  'private-preview',
  'public-preview',
  'rolling-out',
];
export const RESOURCE_WINDOW_DAYS = 365;

/** The newest date known for an item: published, or any milestone. */
export function latestDate(item: Pick<ItemSummary, 'publishedAt' | 'dates'>): string {
  let latest = (item.publishedAt ?? '').slice(0, 10);
  for (const d of Object.values(item.dates ?? {})) if (d?.value && d.value > latest) latest = d.value;
  return latest;
}

export function isResourceTracked(
  item: Pick<ItemSummary, 'stage' | 'publishedAt' | 'dates'>,
  today: string,
): boolean {
  if (!RESOURCE_STAGES.includes(item.stage)) return false;
  const cutoff = new Date(Date.parse(`${today}T00:00:00Z`) - RESOURCE_WINDOW_DAYS * 86_400_000)
    .toISOString()
    .slice(0, 10);
  return latestDate(item) >= cutoff;
}

export const RESOURCE_KINDS: Record<ResourceKind, { label: string; order: number }> = {
  docs: { label: 'Documentation', order: 0 },
  sample: { label: 'Code samples', order: 1 },
  code: { label: 'Code and projects', order: 2 },
  training: { label: 'Training', order: 3 },
  article: { label: 'Articles', order: 4 },
  qa: { label: 'Questions and answers', order: 5 },
};

export const RESOURCE_PROVIDERS: Record<
  ResourceProviderId,
  { label: string; homepage: string; description: string }
> = {
  learn: {
    label: 'Microsoft Learn',
    homepage: 'https://learn.microsoft.com',
    description: 'Documentation and training, from the Learn search API.',
  },
  'learn-samples': {
    label: 'Microsoft Learn code samples',
    homepage: 'https://learn.microsoft.com/samples/browse/',
    description: 'Official code samples, from the Learn samples browser.',
  },
  devblogs: {
    label: 'Microsoft DevBlogs',
    homepage: 'https://devblogs.microsoft.com',
    description:
      "Articles from Microsoft's developer blogs (searched at most every 10 seconds, as the site asks).",
  },
  github: {
    label: 'GitHub',
    homepage: 'https://github.com',
    description: 'Public repositories from Microsoft and the community, from the GitHub search API.',
  },
  stackoverflow: {
    label: 'Stack Overflow',
    homepage: 'https://stackoverflow.com',
    description: 'Community questions with answers, from the Stack Exchange API (a daily quota).',
  },
};
