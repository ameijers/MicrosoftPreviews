// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import {
  sameFuzzyDate,
  type ChangeEvent,
  type ChangeType,
  type FuzzyDate,
  type HistoryEntry,
  type ItemDates,
  type MappedItem,
  type PreviewItem,
} from '@radar/shared';

/** History entries kept per item (oldest dropped first). */
export const MAX_HISTORY = 50;

const DATE_FIELDS: (keyof ItemDates)[] = [
  'previewStart',
  'previewEnd',
  'rolloutStart',
  'gaDate',
  'retirementDate',
  'announced',
];

export interface MergeResult {
  item: PreviewItem;
  changes: ChangeEvent[];
  /** Anything about the stored document changed (it must be written). */
  changed: boolean;
  /** Set when the partition key (family) changed: the old document must be deleted. */
  previousFamily?: string;
}

/** JSON with sorted keys, so property order never counts as a change. */
export function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_k, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)),
        )
      : v,
  );
}

function mappedPart(item: PreviewItem): MappedItem {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { firstSeen, lastModified, history, removedAt, ...rest } = item;
  return rest;
}

function changeEvent(
  item: MappedItem,
  at: string,
  type: ChangeType,
  field?: string,
  from?: unknown,
  to?: unknown,
): ChangeEvent {
  return {
    id: `${item.id}:${at}:${field ?? type}`,
    itemId: item.id,
    at,
    type,
    ...(field ? { field, from: from ?? null, to: to ?? null } : {}),
    title: item.title,
    source: item.source,
    productFamily: item.productFamily,
    products: item.products,
    stage: item.stage,
  };
}

/**
 * Combines a freshly mapped item with what is stored: keeps firstSeen, appends history for stage, date,
 * title and status changes, and emits change events for the "What's new" feed.
 */
export function mergeItem(
  existing: PreviewItem | undefined,
  mapped: MappedItem,
  now: string,
  opts: { recordAdded: boolean },
): MergeResult {
  if (!existing) {
    return {
      item: { ...mapped, firstSeen: now, lastModified: now, history: [] },
      changes: opts.recordAdded ? [changeEvent(mapped, now, 'added')] : [],
      changed: true,
    };
  }

  // An AI suggestion is kept until the rules (or the source) say something better.
  const next: MappedItem =
    mapped.howToAccess.confidence === 'unknown' && existing.howToAccess.confidence === 'ai-suggested'
      ? { ...mapped, howToAccess: existing.howToAccess }
      : mapped;

  const history: HistoryEntry[] = [];
  const changes: ChangeEvent[] = [];
  const record = (field: string, from: unknown, to: unknown, type?: ChangeType) => {
    history.push({ at: now, field, from: from ?? null, to: to ?? null });
    if (type) changes.push(changeEvent(next, now, type, field, from, to));
  };

  if (existing.stage !== next.stage) record('stage', existing.stage, next.stage, 'stage');
  if (existing.title !== next.title) record('title', existing.title, next.title, 'title');
  if (existing.sourceStatus !== next.sourceStatus)
    record('sourceStatus', existing.sourceStatus, next.sourceStatus);
  for (const k of DATE_FIELDS) {
    const a: FuzzyDate | undefined = existing.dates[k];
    const b: FuzzyDate | undefined = next.dates[k];
    if (!sameFuzzyDate(a, b)) record(`dates.${k}`, a, b, 'date');
  }
  if (existing.productFamily !== next.productFamily) {
    record('productFamily', existing.productFamily, next.productFamily);
  }

  const restored = Boolean(existing.removedAt);
  if (restored) changes.push(changeEvent(next, now, 'restored'));

  const contentChanged = stableStringify(mappedPart(existing)) !== stableStringify(next);
  if (!contentChanged && !restored) return { item: existing, changes: [], changed: false };

  return {
    item: {
      ...next,
      firstSeen: existing.firstSeen,
      lastModified: contentChanged ? now : existing.lastModified,
      history: [...existing.history, ...history].slice(-MAX_HISTORY),
    },
    changes,
    changed: true,
    ...(existing.productFamily !== next.productFamily ? { previousFamily: existing.productFamily } : {}),
  };
}

/** Marks an item that a full fetch no longer returns. */
export function markRemoved(existing: PreviewItem, now: string): MergeResult {
  return {
    item: {
      ...existing,
      removedAt: now,
      history: [...existing.history, { at: now, field: 'removed', from: null, to: now }].slice(-MAX_HISTORY),
    },
    changes: [changeEvent(existing, now, 'removed')],
    changed: true,
  };
}
