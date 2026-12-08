// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { addQuarters, fuzzyDateEnd, type FuzzyDate, type ItemSummary, type Stage } from '@radar/shared';
import { cloudValues, FAMILY_ORDER, familyValues, LIFECYCLE, passes, type Skip } from './facets';
import type { Lanes, ViewState } from './state';

/**
 * The Quarter view (design/screens/Main.dc.html): every milestone, meaning a feature reaching a stage,
 * that falls in one quarter, laid out on a day grid. Our features play the part of the design's
 * "products": each has its own preview, rollout, GA and retirement dates.
 */
export interface QuarterMilestone {
  item: ItemSummary;
  /** The stage reached at this milestone. */
  stage: Stage;
  date: FuzzyDate;
  /** Starts after today: drawn with a dashed border. */
  planned: boolean;
}

export function milestonesOf(item: ItemSummary): QuarterMilestone[] {
  const d = item.dates;
  const out: Omit<QuarterMilestone, 'planned' | 'item'>[] = [];
  if (d.previewStart)
    out.push({
      stage: item.stage === 'private-preview' ? 'private-preview' : 'public-preview',
      date: d.previewStart,
    });
  if (d.rolloutStart) out.push({ stage: 'rolling-out', date: d.rolloutStart });
  if (d.gaDate) out.push({ stage: 'ga', date: d.gaDate });
  if (d.retirementDate) out.push({ stage: 'retiring', date: d.retirementDate });
  // Announcements (Azure Updates, Learn, blogs) carry only their publication date: that is when the
  // stage they announce was reached.
  if (
    out.length === 0 &&
    d.announced &&
    LIFECYCLE.some((s) => s.id === item.stage) &&
    item.stage !== 'planned'
  )
    out.push({ stage: item.stage, date: d.announced });
  return out.map((m) => ({ ...m, item, planned: false }));
}

const DAY = 86_400_000;
const t = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const days = (a: string, b: string) => Math.round((t(b) - t(a)) / DAY);

export interface Quarter {
  start: string;
  /** First day of the next quarter. */
  end: string;
  days: number;
  label: string;
  /** "Oct 1 – Dec 31, 2026" */
  range: string;
  months: { label: string; col: string; left: number }[];
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function quarterOf(start: string): Quarter {
  const end = addQuarters(start, 1);
  const n = days(start, end);
  const y = start.slice(0, 4);
  const m0 = Number(start.slice(5, 7)) - 1;
  const last = new Date(t(end) - DAY).getUTCDate();
  const months = [0, 1, 2].map((i) => {
    const a = addMonths(start, i);
    const off = days(start, a);
    return {
      label: `${MON[m0 + i]} ${y}`,
      col: `${off + 1} / span ${days(a, addMonths(start, i + 1))}`,
      left: (off / n) * 100,
    };
  });
  return {
    start,
    end,
    days: n,
    label: `Q${m0 / 3 + 1} ${y}`,
    range: `${MON[m0]} 1 – ${MON[m0 + 2]} ${last}, ${y}`,
    months,
  };
}

function addMonths(iso: string, n: number): string {
  const d = new Date(t(iso));
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)).toISOString().slice(0, 10);
}

/** Milestones dated in the quarter, with whether each starts after today. */
export function quarterMilestones(items: ItemSummary[], q: Quarter, today: string): QuarterMilestone[] {
  const out: QuarterMilestone[] = [];
  for (const item of items)
    for (const m of milestonesOf(item))
      if (m.date.value >= q.start && m.date.value < q.end) out.push({ ...m, planned: m.date.value > today });
  return out;
}

/** Status and family filters plus search, as on the board: status means the stage reached. */
export function milestonePasses(m: QuarterMilestone, s: ViewState, skip?: Skip): boolean {
  if (skip !== 'st' && !passes(s.st, m.stage)) return false;
  if (skip !== 'fam' && !passes(s.fam, familyValues(m.item))) return false;
  if (skip !== 'cl' && !passes(s.cl, cloudValues(m.item))) return false;
  if (s.src.length && !s.src.includes(m.item.source)) return false;
  if (!s.q) return true;
  const hay = [m.item.title, m.item.productFamily, ...m.item.products, ...m.item.tags]
    .join(' ')
    .toLowerCase();
  return s.q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}

/** The shortest pill, in days, so the name and date stay readable (as in the mockup). */
const MIN_SPAN = 26;

/**
 * Grid placement: a pill starts on its date and is at least MIN_SPAN days wide. A date that is only a
 * month or a quarter covers that whole period, so the board doesn't suggest a precise day we don't have.
 */
export function placement(m: QuarterMilestone, q: Quarter): { start: number; span: number } {
  const offset = days(q.start, m.date.value);
  const period = m.date.precision === 'day' ? 1 : days(m.date.value, fuzzyDateEnd(m.date));
  const span = Math.min(q.days, Math.max(MIN_SPAN, Math.min(period, q.days - offset)));
  const start = Math.max(1, Math.min(offset + 1, q.days - span + 1));
  return { start, span };
}

export interface Lane {
  id: string;
  label: string;
  items: QuarterMilestone[];
}

const byDate = (a: QuarterMilestone, b: QuarterMilestone) =>
  a.date.value.localeCompare(b.date.value) || a.item.title.localeCompare(b.item.title);

/** Lanes by family or by stage reached, in the design's order; empty lanes are left out. */
export function lanesOf(ms: QuarterMilestone[], by: Lanes): Lane[] {
  const defs =
    by === 'family'
      ? FAMILY_ORDER.map((f) => ({
          id: f,
          label: f,
          match: (m: QuarterMilestone) => m.item.productFamily === f,
        }))
      : LIFECYCLE.map((s) => ({
          id: s.id,
          label: s.label,
          match: (m: QuarterMilestone) => m.stage === s.id,
        }));
  return defs
    .map((d) => ({ id: d.id, label: d.label, items: ms.filter(d.match).sort(byDate) }))
    .filter((l) => l.items.length > 0);
}

export interface LifecycleStep {
  stage: Stage;
  date: FuzzyDate;
  /** The latest stage reached by today. */
  now: boolean;
  planned: boolean;
}

/**
 * The detail panel's lifecycle list: each stage with its date, in order. The current one is the latest
 * dated on or before today (design/DESIGN.md §4); a stage is planned when its date is after today.
 */
export function lifecycleOf(item: ItemSummary, today: string): LifecycleStep[] {
  const steps = milestonesOf(item).sort((a, b) => a.date.value.localeCompare(b.date.value));
  let current = -1;
  steps.forEach((s, i) => {
    if (s.date.value <= today) current = i;
  });
  return steps.map((s, i) => ({
    stage: s.stage,
    date: s.date,
    now: i === current,
    planned: s.date.value > today,
  }));
}

/** Where today falls on the grid, as a percentage, or undefined outside the quarter. */
export function todayPercent(q: Quarter, today: string): number | undefined {
  if (today < q.start || today >= q.end) return undefined;
  return ((days(q.start, today) + 0.5) / q.days) * 100;
}

/** Short stage names for pills and bars. */
export const STAGE_SHORT: Partial<Record<Stage, string>> = {
  'private-preview': 'Private preview',
  'public-preview': 'Public preview',
  'rolling-out': 'Rolling out',
  ga: 'GA',
  retiring: 'Retires',
};

/** "Oct 14" for a day, "Oct 2026" for a month, the source's label otherwise. */
export function shortDate(d: FuzzyDate): string {
  const m = MON[Number(d.value.slice(5, 7)) - 1]!;
  if (d.precision === 'day') return `${m} ${Number(d.value.slice(8, 10))}`;
  if (d.precision === 'month') return `${m} ${d.value.slice(0, 4)}`;
  return d.label;
}

export interface LaneColumns {
  /** Dated only to the quarter, half or year: they belong to no one month, so they get their own row. */
  across: QuarterMilestone[];
  /** One list per month of the quarter, by date. */
  months: QuarterMilestone[][];
}

/**
 * A lane's milestones per month column. Each month is listed (and shortened) on its own, so a busy
 * month can never hide the next one; a date known only to the quarter is not pretended to be in its
 * first month.
 */
export function laneColumns(items: QuarterMilestone[], q: Quarter): LaneColumns {
  const across: QuarterMilestone[] = [];
  const months: QuarterMilestone[][] = [[], [], []];
  const first = Number(q.start.slice(5, 7));
  for (const m of items) {
    if (m.date.precision !== 'day' && m.date.precision !== 'month') {
      across.push(m);
      continue;
    }
    const i = Number(m.date.value.slice(5, 7)) - first;
    months[Math.max(0, Math.min(2, i))]!.push(m);
  }
  return { across, months };
}

/** Where today's line goes in a month list: the number of milestones dated before today. */
export function todayIndex(items: QuarterMilestone[], today: string): number {
  return items.filter((m) => m.date.value < today).length;
}
