// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import type { ItemSummary, Stage, Topic } from '@radar/shared';
import { milestonesOf } from './quarter';
import { QUARTER_COUNT, YEARS } from './timeline';

/** "Recent" and "coming up": this many days either side of today. */
export const WINDOW_DAYS = 90;
const DAY = 86_400_000;
const t = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

export interface TopicStats {
  topic: Topic;
  /** Members that pass the filters, the most typical first. */
  items: ItemSummary[];
  /** Families with their member count, largest first. */
  families: { family: string; count: number }[];
  /** Members by status. */
  stages: Partial<Record<Stage, number>>;
  /** Milestones reached in the last WINDOW_DAYS. */
  recent: number;
  /** Milestones in the next WINDOW_DAYS. */
  upcoming: number;
  /** Members first published in the last WINDOW_DAYS. */
  fresh: number;
  /** Members with anything in the window either side of today: what "most active" sorts by. */
  active: number;
  /** Milestones per quarter, 2024–2028 (20 values), for the sparkline. */
  perQuarter: number[];
}

/** A topic's numbers over the members that pass the filters (`byId` holds only those). */
export function topicStats(topic: Topic, byId: Map<string, ItemSummary>, today: string): TopicStats {
  const items = topic.members.flatMap((id) => {
    const i = byId.get(id);
    return i ? [i] : [];
  });
  const fam = new Map<string, number>();
  const stages: Partial<Record<Stage, number>> = {};
  const perQuarter = new Array<number>(QUARTER_COUNT).fill(0);
  const now = t(today);
  const from = now - WINDOW_DAYS * DAY;
  const to = now + WINDOW_DAYS * DAY;
  let recent = 0;
  let upcoming = 0;
  let fresh = 0;
  let active = 0;
  for (const i of items) {
    fam.set(i.productFamily, (fam.get(i.productFamily) ?? 0) + 1);
    stages[i.stage] = (stages[i.stage] ?? 0) + 1;
    let busy = false;
    for (const m of milestonesOf(i)) {
      const d = t(m.date.value);
      const y = Number(m.date.value.slice(0, 4));
      const q = (y - YEARS[0]!) * 4 + Math.floor((Number(m.date.value.slice(5, 7)) - 1) / 3);
      if (q >= 0 && q < QUARTER_COUNT) perQuarter[q]!++;
      if (d > from && d <= now) {
        recent++;
        busy = true;
      } else if (d > now && d <= to) {
        upcoming++;
        busy = true;
      }
    }
    const published = Date.parse(i.publishedAt);
    if (published > from && published <= now + DAY) {
      fresh++;
      busy = true;
    }
    if (busy) active++;
  }
  return {
    topic,
    items,
    families: [...fam.entries()]
      .map(([family, count]) => ({ family, count }))
      .sort((a, b) => b.count - a.count || a.family.localeCompare(b.family)),
    stages,
    recent,
    upcoming,
    fresh,
    active,
    perQuarter,
  };
}

export type TopicSort = 'active' | 'size' | 'name';

export function sortTopics(list: TopicStats[], by: TopicSort): TopicStats[] {
  const name = (a: TopicStats, b: TopicStats) => a.topic.label.localeCompare(b.topic.label);
  return [...list].sort((a, b) =>
    by === 'name'
      ? name(a, b)
      : by === 'size'
        ? b.items.length - a.items.length || name(a, b)
        : b.active - a.active || b.items.length - a.items.length || name(a, b),
  );
}

/** Does a topic's name, terms or products contain every word of the query? */
export function topicMatches(s: TopicStats, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [s.topic.label, ...s.topic.terms, ...s.topic.products, ...s.families.map((f) => f.family)]
    .join(' ')
    .toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** The topics a feature belongs to (normally one). */
export function topicsOf(topics: Topic[], id: string): Topic[] {
  return topics.filter((t) => t.members.includes(id));
}
