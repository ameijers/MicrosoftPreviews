// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { fuzzyDateEnd } from './fuzzyDate.js';
import type { FuzzyDate, ItemDates, PreviewItem } from './types.js';

export type MilestoneKind = 'preview' | 'rollout' | 'ga' | 'retirement' | 'announced';

/** The date that matters most for an item right now, as shown on the roadmap and the timeline. */
export interface Milestone {
  kind: MilestoneKind;
  date: FuzzyDate;
  /** True when the whole period lies before today: the item reached it and has no later date. */
  past: boolean;
}

const CANDIDATES: [keyof ItemDates, MilestoneKind][] = [
  ['previewStart', 'preview'],
  ['rolloutStart', 'rollout'],
  ['gaDate', 'ga'],
  ['retirementDate', 'retirement'],
];

const FUTURE_LABEL: Record<MilestoneKind, string> = {
  preview: 'Preview',
  rollout: 'Rollout',
  ga: 'GA',
  retirement: 'Retires',
  announced: 'Announced',
};

const PAST_LABEL: Record<MilestoneKind, string> = {
  preview: 'In preview since',
  rollout: 'Rolling out since',
  ga: 'GA since',
  retirement: 'Retired',
  announced: 'Announced',
};

/**
 * The next milestone: the earliest preview, rollout, GA or retirement date whose period hasn't ended
 * yet ("Q4 2026" still counts in December 2026). When every date is behind us, the latest one, marked
 * `past`. Retiring items only look at their retirement date. Items with none of these fall back to the
 * announcement date. `today` is an ISO date.
 */
export function nextMilestone(
  item: Pick<PreviewItem, 'dates' | 'stage'>,
  today: string,
): Milestone | undefined {
  const d = item.dates;
  const found = CANDIDATES.filter(([k]) => d[k] && (item.stage !== 'retiring' || k === 'retirementDate')).map(
    ([k, kind]) => ({ kind, date: d[k]! }),
  );
  if (found.length === 0) {
    return d.announced
      ? { kind: 'announced', date: d.announced, past: fuzzyDateEnd(d.announced) <= today }
      : undefined;
  }
  const upcoming = found
    .filter((m) => fuzzyDateEnd(m.date) > today)
    .sort((a, b) => a.date.value.localeCompare(b.date.value));
  if (upcoming.length) return { ...upcoming[0]!, past: false };
  const latest = found.reduce((a, b) => (b.date.value > a.date.value ? b : a));
  return { ...latest, past: true };
}

/** "GA Feb 2027", "In preview since Mar 2026". */
export function milestoneLabel(m: Milestone): string {
  return `${(m.past ? PAST_LABEL : FUTURE_LABEL)[m.kind]} ${m.date.label}`;
}

/**
 * The milestone plus the GA date when GA comes later: "Preview February 2027 → GA Q3 2027".
 * Lets one marker or card carry both dates people ask about.
 */
export function milestoneSummary(item: Pick<PreviewItem, 'dates'>, m: Milestone): string {
  const ga = item.dates.gaDate;
  const thenGa = (m.kind === 'preview' || m.kind === 'rollout') && ga && ga.value > m.date.value;
  return thenGa ? `${milestoneLabel(m)} → GA ${ga.label}` : milestoneLabel(m);
}

/** First day of the quarter containing an ISO date, e.g. "2026-11-15" → "2026-10-01". */
export function quarterStart(iso: string): string {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  return `${y}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, '0')}-01`;
}

/** "2026-10-01" → "Q4 2026". */
export function quarterLabel(start: string): string {
  return `Q${Math.floor((Number(start.slice(5, 7)) - 1) / 3) + 1} ${start.slice(0, 4)}`;
}

/** The quarter `n` quarters after the one starting at `start`. */
export function addQuarters(start: string, n: number): string {
  const months = Number(start.slice(0, 4)) * 12 + Number(start.slice(5, 7)) - 1 + n * 3;
  return `${Math.floor(months / 12)}-${String((months % 12) + 1).padStart(2, '0')}-01`;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Drops a leading product name from a title when the product is already shown next to it:
 * ("Data Loss Prevention - Adaptive scopes", "Microsoft Purview") stays, but
 * ("Microsoft Teams: Town hall recordings", "Microsoft Teams") → "Town hall recordings".
 * Also handles the product without its "Microsoft "/"Azure " prefix.
 */
export function trimProductPrefix(title: string, product: string): string {
  const names = [product, product.replace(/^(Microsoft|Azure)\s+/i, '')].filter((n) => n.length >= 3);
  for (const name of names) {
    const m = new RegExp(`^${escape(name)}\\s*[:\\-–—|]\\s+(.{8,})$`, 'i').exec(title);
    if (m) return m[1]!;
  }
  return title;
}
