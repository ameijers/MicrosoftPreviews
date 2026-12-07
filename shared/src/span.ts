// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { fuzzyDateEnd } from './fuzzyDate.js';
import type { FuzzyDate, ItemDates, PreviewItem, Stage } from './types.js';

/**
 * Where an item sits on the timeline.
 * - `range`: a bar from `start` to `end` (end exclusive). A single fuzzy date ("Q2 2027") becomes a bar
 *   spanning its uncertainty rather than an invented day.
 * - `point`: a single day, or an announcement drawn at the start of its period.
 */
export interface ItemSpan {
  kind: 'range' | 'point';
  start: string;
  end: string;
  /** True when any date involved is less precise than a day (drawn dashed). */
  fuzzy: boolean;
  /** Labels for the tooltip, e.g. "Preview October 2026 → GA February 2027". */
  label: string;
}

const LABELS: Record<keyof ItemDates, string> = {
  previewStart: 'Preview',
  previewEnd: 'Preview ends',
  rolloutStart: 'Rollout',
  gaDate: 'GA',
  retirementDate: 'Retirement',
  announced: 'Announced',
};

/** The dates that define the bar, in lifecycle order. Retiring items only show their retirement. */
function spanDates(dates: ItemDates, stage: Stage): [keyof ItemDates, FuzzyDate][] {
  const keys: (keyof ItemDates)[] =
    stage === 'retiring' && dates.retirementDate
      ? ['retirementDate']
      : ['previewStart', 'rolloutStart', 'gaDate', 'previewEnd', 'retirementDate'];
  const found = keys.flatMap((k) => (dates[k] ? [[k, dates[k]] as [keyof ItemDates, FuzzyDate]] : []));
  if (found.length === 0 && dates.announced) found.push(['announced', dates.announced]);
  return found;
}

export function itemSpan(item: Pick<PreviewItem, 'dates' | 'stage' | 'kind'>): ItemSpan | undefined {
  const found = spanDates(item.dates, item.stage);
  if (found.length === 0) return undefined;
  const start = found.reduce((a, b) => (b[1].value < a[1].value ? b : a));
  const last = found.reduce((a, b) => (fuzzyDateEnd(b[1]) > fuzzyDateEnd(a[1]) ? b : a));
  const fuzzy = found.some(([, d]) => d.precision !== 'day');
  const label = found.map(([k, d]) => `${LABELS[k]} ${d.label}`).join(' → ');

  if (found.length === 1) {
    const d = start[1];
    if (d.precision === 'day' || item.kind === 'announcement') {
      return { kind: 'point', start: d.value, end: d.value, fuzzy, label };
    }
  }
  return { kind: 'range', start: start[1].value, end: fuzzyDateEnd(last[1]), fuzzy, label };
}

/** The single date used to sort items: the next milestone for the item's stage. */
export function primaryDate(item: Pick<PreviewItem, 'dates' | 'stage'>): FuzzyDate | undefined {
  const d = item.dates;
  switch (item.stage) {
    case 'planned':
    case 'private-preview':
    case 'public-preview':
      return d.previewStart ?? d.gaDate ?? d.announced;
    case 'rolling-out':
      return d.rolloutStart ?? d.gaDate ?? d.announced;
    case 'ga':
      return d.gaDate ?? d.announced ?? d.previewStart;
    case 'retiring':
      return d.retirementDate ?? d.announced;
    default:
      return d.gaDate ?? d.previewStart ?? d.retirementDate ?? d.announced;
  }
}

/** Whether the item's span overlaps [from, to) (ISO dates). Undated items never overlap. */
export function spanOverlaps(span: ItemSpan | undefined, from?: string, to?: string): boolean {
  if (!span) return false;
  const end = span.kind === 'point' ? span.start : span.end;
  if (from && (span.kind === 'point' ? end < from : end <= from)) return false;
  if (to && span.start >= to) return false;
  return true;
}
