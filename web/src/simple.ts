// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import type { FuzzyDate, ItemSummary, Stage } from '@radar/shared';
import { famDepth, familyValues, famKeyLabel } from './facets';
import { milestonesOf, type QuarterMilestone } from './quarter';
import { buildReport, type Report } from './report';

/**
 * The simple view: three plain lists instead of boards and timelines. What arrived in the last 30
 * days, what is expected in the next 3 months, and what goes away in the next 12. Each feature once
 * per list, with its status in words.
 */

export type SectionId = 'new' | 'coming' | 'going';

export interface SimpleEntry {
  item: ItemSummary;
  /** The milestone that puts it in this list. */
  milestone: QuarterMilestone;
  /** "Available to everyone since 2 December 2026", "Release expected January 2027". */
  sentence: string;
}

export interface SimpleSection {
  id: SectionId;
  title: string;
  /** One line under the title saying what's in it. */
  hint: string;
  entries: SimpleEntry[];
}

export const NEW_DAYS = 30;
export const COMING_MONTHS = 3;
export const GOING_MONTHS = 12;

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** A date as people say it: "2 December 2026", "December 2026", or the source's own label ("Q1 2027"). */
export function plainDate(d: FuzzyDate): string {
  const month = MONTHS[Number(d.value.slice(5, 7)) - 1];
  if (d.precision === 'day') return `${Number(d.value.slice(8, 10))} ${month} ${d.value.slice(0, 4)}`;
  if (d.precision === 'month') return `${month} ${d.value.slice(0, 4)}`;
  return d.label;
}

const addDays = (iso: string, n: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const addMonths = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};

const REACHED: Partial<Record<Stage, string>> = {
  'private-preview': 'Preview for selected customers since',
  'public-preview': 'Try it now: in preview since',
  'rolling-out': 'Rolling out since',
  ga: 'Available to everyone since',
};
const EXPECTED: Partial<Record<Stage, string>> = {
  'private-preview': 'Preview for selected customers expected',
  'public-preview': 'Preview expected',
  'rolling-out': 'Rollout expected to start',
  ga: 'Release to everyone expected',
};

/** The release that follows a preview or rollout, if the source gives one: ", full release expected …". */
function then(item: ItemSummary, after: FuzzyDate): string {
  const ga = item.dates.gaDate;
  return ga && ga.value > after.value ? `; full release expected ${plainDate(ga)}` : '';
}

export function sentenceOf(section: SectionId, m: QuarterMilestone): string {
  const when = plainDate(m.date);
  if (section === 'going') return `Retires ${when}`;
  if (section === 'new') {
    const lead = REACHED[m.stage] ?? 'Announced';
    const extra = m.stage === 'rolling-out' ? '. It may not have reached your organisation yet' : '';
    return `${lead} ${when}${m.stage === 'ga' ? '' : then(m.item, m.date)}${extra}`;
  }
  return `${EXPECTED[m.stage] ?? 'Expected'} ${when}${m.stage === 'ga' ? '' : then(m.item, m.date)}`;
}

/** The three lists, for the features that pass the filters. */
export function simpleSections(items: ItemSummary[], today: string): SimpleSection[] {
  const newFrom = addDays(today, -NEW_DAYS);
  const comingTo = addMonths(today, COMING_MONTHS);
  const goingTo = addMonths(today, GOING_MONTHS);
  const pick = new Map<SectionId, Map<string, QuarterMilestone>>([
    ['new', new Map()],
    ['coming', new Map()],
    ['going', new Map()],
  ]);
  for (const item of items)
    for (const m of milestonesOf(item)) {
      const v = m.date.value;
      let id: SectionId | undefined;
      if (m.stage === 'retiring') id = v >= today && v <= goingTo ? 'going' : undefined;
      // A date known only to the quarter or year is too vague to call "new".
      else if (v <= today && v >= newFrom && (m.date.precision === 'day' || m.date.precision === 'month'))
        id = 'new';
      else if (v > today && v <= comingTo) id = 'coming';
      if (!id) continue;
      const list = pick.get(id)!;
      const had = list.get(item.id);
      // One entry per feature: the latest step that's new, the first one that's coming.
      if (!had || (id === 'new' ? v > had.date.value : v < had.date.value)) list.set(item.id, m);
    }
  const entries = (id: SectionId, newestFirst = false) =>
    [...pick.get(id)!.values()]
      .sort(
        (a, b) =>
          (newestFirst
            ? b.date.value.localeCompare(a.date.value)
            : a.date.value.localeCompare(b.date.value)) || a.item.title.localeCompare(b.item.title),
      )
      .map((m) => ({ item: m.item, milestone: m, sentence: sentenceOf(id, m) }));
  return [
    {
      id: 'new',
      title: 'New in the last 30 days',
      hint: 'Previews that started and features that became available.',
      entries: entries('new', true),
    },
    {
      id: 'coming',
      title: 'Coming in the next 3 months',
      hint: 'Previews and releases Microsoft expects soon. Dates can move.',
      entries: entries('coming'),
    },
    {
      id: 'going',
      title: 'Going away in the next 12 months',
      hint: 'Features and products Microsoft will retire or stop supporting.',
      entries: entries('going'),
    },
  ];
}

/** Products and areas to pick from, most features first: [filter key, label, count]. */
export function productChoices(items: ItemSummary[]): [string, string, number][] {
  const count = new Map<string, number>();
  for (const i of items) for (const k of familyValues(i)) count.set(k, (count.get(k) ?? 0) + 1);
  return [...count.entries()]
    .filter(([k]) => !k.endsWith('::other') && !k.endsWith('::(general)'))
    .map(([k, n]): [string, string, number] => [k, famDepth(k) === 0 ? `${k} (all)` : famKeyLabel(k), n])
    .sort((a, b) => b[2] - a[2]);
}

/** The export of the simple view: its three lists, each feature with its sentence. */
export function simpleReport(
  sections: SimpleSection[],
  info: { filters: string; link: string },
  now = new Date(),
): { report: Report; items: ItemSummary[] } {
  const items = [
    ...new Map(sections.flatMap((s) => s.entries.map((e) => [e.item.id, e.item] as const))).values(),
  ];
  const base = buildReport([], { scope: 'new, coming and going', ...info }, now);
  const byId = new Map(
    buildReport(items, { scope: '', ...info }, now)
      .groups.flatMap((g) => g.items)
      .map((i) => [i.id, i]),
  );
  return {
    items,
    report: {
      ...base,
      count: items.length,
      groups: sections.map((s) => ({
        family: s.title,
        items: s.entries.map((e) => ({ ...byId.get(e.item.id)!, dates: e.sentence })),
      })),
    },
  };
}
