// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import type { FuzzyDate, ItemSummary, Stage } from '@radar/shared';
import { FAMILY_ORDER } from './facets';
import { milestonesOf, shortDate, STAGE_SHORT, type QuarterMilestone } from './quarter';
import { ZOOM_MAX, ZOOM_MIN, type Zoom } from './state';

/**
 * The multi-year timeline (design/screens/Timeline.dc.html, DESIGN.md §3): one row per feature, with
 * a bar segment per stage running from that stage's date to the next one's.
 */
export const AXIS_START = '2024-01-01';
/** Exclusive: the axis ends with 2028. */
export const AXIS_END = '2029-01-01';
export const YEARS = [2024, 2025, 2026, 2027, 2028];
export const QUARTER_COUNT = YEARS.length * 4;

/** How wide the track is, as a percentage of the visible area: the axis spans 60 months. */
export const zoomWidth = (months: Zoom) => (60 / months) * 100;

/** "2 years", "18 months", "6 months". */
export function zoomLabel(months: Zoom): string {
  if (months % 12 === 0) return months === 12 ? '1 year' : `${months / 12} years`;
  return `${months} months`;
}

/**
 * The slider runs 0–100 from zoomed out (5 years) to zoomed in (6 months), on a log scale so every
 * step feels the same size.
 */
export const sliderOf = (months: Zoom) =>
  Math.round((Math.log(ZOOM_MAX / months) / Math.log(ZOOM_MAX / ZOOM_MIN)) * 100);
export const monthsOf = (slider: number) =>
  Math.round(ZOOM_MAX * Math.pow(ZOOM_MIN / ZOOM_MAX, slider / 100));

const DAY = 86_400_000;
const t = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const T0 = t(AXIS_START);
const T1 = t(AXIS_END);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Position on the axis, 0–100. */
export const axisPct = (date: string) => Math.max(0, Math.min(100, ((t(date) - T0) / (T1 - T0)) * 100));

/** "Oct 2026": the timeline names months, not days. */
export function monthDate(d: FuzzyDate): string {
  return d.precision === 'day' ? shortDate({ ...d, precision: 'month' }) : shortDate(d);
}

export interface Segment {
  stage: Stage;
  left: number;
  width: number;
  /** Starts after today: a dashed outline in the stage colour. */
  planned: boolean;
  /** No later stage is known: fades out (GA, rollout) or runs to today (preview). */
  open: boolean;
  /** Starts before the axis. */
  clipped: boolean;
}

export interface TimelineRow {
  item: ItemSummary;
  milestones: QuarterMilestone[];
  /** The first milestone's date, for ordering rows. */
  first: string;
  /** Days between today and the closest milestone: the rows shown first. */
  nearest: number;
  segs: Segment[];
  marks: { stage: Stage; left: number }[];
  retire?: number;
  /** The latest stage reached or announced, labelled on the selected row. */
  last?: { text: string; left: number };
}

const PREVIEW_MIN_DAYS = 50;

export function rowOf(item: ItemSummary, today: string): TimelineRow | undefined {
  const ms = milestonesOf(item)
    .map((m) => ({ ...m, planned: m.date.value > today }))
    .sort((a, b) => a.date.value.localeCompare(b.date.value));
  if (ms.length === 0) return undefined;

  const segs: Segment[] = [];
  ms.forEach((m, i) => {
    if (m.stage === 'retiring') return;
    const start = m.date.value;
    const later = ms.slice(i + 1);
    // Two stages on one date (common with month precision): the later stage draws the bar.
    if (later.some((n) => n.date.value === start && n.stage !== 'retiring')) return;
    const next = later.find((n) => n.date.value > start)?.date.value;
    let end: string;
    let open = false;
    if (next) end = next;
    else if (m.stage === 'ga' || m.stage === 'rolling-out') {
      end = AXIS_END;
      open = true;
    } else {
      end = iso(Math.max(t(today), t(start) + PREVIEW_MIN_DAYS * DAY));
      open = true;
    }
    if (end <= AXIS_START || start >= AXIS_END) return;
    const left = axisPct(start);
    segs.push({
      stage: m.stage,
      left,
      width: Math.max(0.3, axisPct(end) - left - 0.08),
      planned: m.planned,
      open,
      clipped: start < AXIS_START,
    });
  });

  const inAxis = ms.filter((m) => m.date.value >= AXIS_START && m.date.value < AXIS_END);
  const ret = inAxis.find((m) => m.stage === 'retiring');
  const lastStage = inAxis.filter((m) => m.stage !== 'retiring').at(-1);
  const now = t(today);
  return {
    item,
    milestones: ms,
    first: ms[0]!.date.value,
    nearest: Math.min(...ms.map((m) => Math.abs(t(m.date.value) - now) / DAY)),
    segs,
    marks: inAxis
      .filter((m) => m.stage !== 'retiring')
      .map((m) => ({ stage: m.stage, left: axisPct(m.date.value) })),
    ...(ret ? { retire: axisPct(ret.date.value) } : {}),
    ...(lastStage
      ? {
          last: {
            text: `${STAGE_SHORT[lastStage.stage] ?? lastStage.stage} · ${monthDate(lastStage.date)}`,
            left: axisPct(lastStage.date.value),
          },
        }
      : {}),
  };
}

export interface FamilyGroup {
  family: string;
  /** Features with several stages first (they show a lifecycle), then closest to today. */
  rows: TimelineRow[];
}

/**
 * Rows by family, in the design's family order. Within a family, features with two or more stages
 * come first (a single date draws no lifecycle), then those with a milestone closest to today.
 */
export function groupRows(rows: TimelineRow[]): FamilyGroup[] {
  const by = new Map<string, TimelineRow[]>();
  for (const r of rows) {
    const list = by.get(r.item.productFamily) ?? [];
    list.push(r);
    by.set(r.item.productFamily, list);
  }
  const rank = (f: string) => {
    const i = (FAMILY_ORDER as readonly string[]).indexOf(f);
    return i === -1 ? FAMILY_ORDER.length : i;
  };
  return [...by.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([family, list]) => ({
      family,
      rows: list.sort(
        (a, b) =>
          Number(b.milestones.length > 1) - Number(a.milestones.length > 1) ||
          a.nearest - b.nearest ||
          a.first.localeCompare(b.first),
      ),
    }));
}

/**
 * The rows a family shows: the `limit` closest to today, plus the selected one, in date order so the
 * bars read as a staircase.
 */
export function shownRows(group: FamilyGroup, limit: number, selected?: string): TimelineRow[] {
  const head = group.rows.slice(0, limit);
  if (selected && !head.some((r) => r.item.id === selected)) {
    const sel = group.rows.find((r) => r.item.id === selected);
    if (sel) head.push(sel);
  }
  return head.sort((a, b) => a.first.localeCompare(b.first) || a.item.title.localeCompare(b.item.title));
}

/** Milestones per quarter on the axis, for the overview chart. */
export function quarterCounts(rows: TimelineRow[]): number[] {
  const out = new Array<number>(QUARTER_COUNT).fill(0);
  for (const r of rows)
    for (const m of r.milestones) {
      const i = quarterIndex(m.date.value);
      if (i >= 0 && i < QUARTER_COUNT) out[i]!++;
    }
  return out;
}

/** Index of a date's quarter on the axis (may be outside it). */
export const quarterIndex = (date: string) =>
  (Number(date.slice(0, 4)) - YEARS[0]!) * 4 + Math.floor((Number(date.slice(5, 7)) - 1) / 3);
