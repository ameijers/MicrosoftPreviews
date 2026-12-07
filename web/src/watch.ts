// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { useSyncExternalStore } from 'react';
import {
  fuzzyDateEnd,
  type FuzzyDate,
  type ItemSummary,
  type PreviewItem,
  type ResourceLink,
  type Stage,
} from '@radar/shared';
import { LIFECYCLE_LABEL } from './facets';
import { readStored, writeStored } from './persist';
import { lifecycleOf } from './quarter';

/**
 * Watchlist and alerts (design/screens/Watchlist.dc.html, DESIGN.md §3). Our features play the design's
 * "products". There is no sign-in yet, so the watchlist, what has been read and the alert settings live
 * in this browser's local storage; the change feed is built from each watched feature's own history
 * (stage and date changes the ingestion recorded), the milestones it has reached, and its related links.
 */

// ---- Stored state -------------------------------------------------------------------------------

export type RuleId = 'status' | 'dates' | 'msdocs' | 'community' | 'retire';
export type Frequency = 'instant' | 'daily' | 'weekly' | 'off';

export interface AlertSettings {
  rules: Record<RuleId, boolean>;
  freq: Frequency;
  teams: boolean;
  teamsUrl: string;
  rss: boolean;
}

export interface WatchState {
  /** Watched feature ids, most recently added first. */
  ids: string[];
  /** Feed entries marked as read. */
  read: string[];
  settings: AlertSettings;
}

export const MAX_WATCHED = 50;
const MAX_READ = 2000;
const KEY = 'radar.watch';

export const DEFAULT_SETTINGS: AlertSettings = {
  rules: { status: true, dates: true, msdocs: true, community: false, retire: true },
  freq: 'daily',
  teams: false,
  teamsUrl: '',
  rss: false,
};

const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const ID = /^[0-9a-f]{16}$/;

function isWatchState(v: unknown): v is WatchState {
  if (!v || typeof v !== 'object') return false;
  const o = v as Partial<WatchState>;
  return isStrings(o.ids) && isStrings(o.read) && !!o.settings && typeof o.settings === 'object';
}

/** Whatever was stored, made safe: unknown keys dropped, bad values back to their default. */
export function normalise(v: WatchState | undefined): WatchState {
  const s = v?.settings;
  const rules = { ...DEFAULT_SETTINGS.rules };
  for (const k of Object.keys(rules) as RuleId[])
    if (typeof s?.rules?.[k] === 'boolean') rules[k] = s.rules[k];
  return {
    ids: [...new Set((v?.ids ?? []).filter((id) => ID.test(id)))].slice(0, MAX_WATCHED),
    read: (v?.read ?? []).slice(-MAX_READ),
    settings: {
      rules,
      freq:
        (['instant', 'daily', 'weekly', 'off'] as const).find((f) => f === s?.freq) ?? DEFAULT_SETTINGS.freq,
      teams: s?.teams === true,
      teamsUrl: typeof s?.teamsUrl === 'string' ? s.teamsUrl.slice(0, 500) : '',
      rss: s?.rss === true,
    },
  };
}

let current: WatchState = normalise(readStored(KEY, isWatchState));
const listeners = new Set<() => void>();

function set(next: WatchState) {
  current = normalise(next);
  writeStored(KEY, current);
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useWatch(): WatchState {
  return useSyncExternalStore(subscribe, () => current);
}

export const watchActions = {
  toggle(id: string) {
    set({
      ...current,
      ids: current.ids.includes(id) ? current.ids.filter((x) => x !== id) : [id, ...current.ids],
    });
  },
  markRead(ids: string[]) {
    set({ ...current, read: [...new Set([...current.read, ...ids])] });
  },
  settings(patch: Partial<AlertSettings>) {
    set({ ...current, settings: { ...current.settings, ...patch } });
  },
  /** Tests only. */
  reset(state?: WatchState) {
    set(normalise(state));
  },
};

/** A Teams or Power Automate webhook address (https only). Anything else is not saved as valid. */
export function validWebhook(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.username === '' && u.password === '';
  } catch {
    return false;
  }
}

// ---- Dates --------------------------------------------------------------------------------------

const DAY = 86_400_000;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const t = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
const daysBetween = (from: string, to: string) => Math.round((t(to) - t(from)) / DAY);

/** "Dec 9, 2026" for a day, the source's label ("Q1 2027", "March 2027") otherwise. */
export function longDate(d: FuzzyDate): string {
  if (d.precision !== 'day') return d.label;
  return `${MON[Number(d.value.slice(5, 7)) - 1]} ${Number(d.value.slice(8, 10))}, ${d.value.slice(0, 4)}`;
}

/** "Dec 5" for the feed's date column. */
export const feedDate = (iso: string) => `${MON[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;

/** "in 3 days", "in 4 months", "today", "2 months ago". */
export function relative(date: string, today: string): string {
  const d = daysBetween(today, date);
  if (d === 0) return 'today';
  const n = Math.abs(d);
  const span = n < 45 ? `${n} ${n === 1 ? 'day' : 'days'}` : `${Math.round(n / 30.4)} months`;
  return d > 0 ? `in ${span}` : `${span} ago`;
}

/**
 * Relative time for a date only as precise as its source: "this month" while today falls inside a
 * month-precise date, so a month-precise milestone never reads as "5 days ago".
 */
export function relativeFuzzy(d: FuzzyDate, today: string): string {
  if (d.precision === 'day') return relative(d.value, today);
  const end = fuzzyDateEnd(d);
  if (d.value <= today && today < end) return `this ${d.precision}`;
  if (today >= end) return relative(new Date(t(end) - DAY).toISOString().slice(0, 10), today);
  return relative(d.value, today);
}

/** The feed's date column: "Dec 5" for a day, "Dec 2026" for a month, the source's label otherwise. */
export function feedDateOf(d: FuzzyDate): string {
  if (d.precision === 'day') return feedDate(d.value);
  if (d.precision === 'month') return `${MON[Number(d.value.slice(5, 7)) - 1]} ${d.value.slice(0, 4)}`;
  return d.label;
}

// ---- Watched cards ------------------------------------------------------------------------------

const DATE_FIELD: Record<string, { stage: Stage; label: string }> = {
  'dates.previewStart': { stage: 'public-preview', label: 'preview' },
  'dates.rolloutStart': { stage: 'rolling-out', label: 'rollout' },
  'dates.gaDate': { stage: 'ga', label: 'GA' },
  'dates.retirementDate': { stage: 'retiring', label: 'retirement' },
};

const isFuzzy = (v: unknown): v is FuzzyDate =>
  !!v &&
  typeof v === 'object' &&
  typeof (v as FuzzyDate).value === 'string' &&
  typeof (v as FuzzyDate).label === 'string';

function weeksText(days: number): string {
  const n = Math.abs(days);
  if (n < 14) return `${n} ${n === 1 ? 'day' : 'days'}`;
  if (n < 63) return `${Math.round(n / 7)} weeks`;
  return `${Math.round(n / 30.4)} months`;
}

export interface WatchCard {
  item: ItemSummary;
  /** The stage reached by today, or the source's stage when no milestone has passed. */
  status: Stage;
  statusLabel: string;
  next?: { stage: Stage; label: string; date: string; when: string };
  since?: { date: string; when: string };
  /** "Announced GA moved 4 weeks later", from the latest change to a date still ahead. */
  moved?: string;
}

export function cardOf(item: ItemSummary, today: string, history?: PreviewItem['history']): WatchCard {
  const steps = lifecycleOf(item, today);
  const now = steps.find((s) => s.now);
  const nextStep = steps.find((s) => s.planned);
  const status = now?.stage ?? item.stage;
  const card: WatchCard = {
    item,
    status,
    statusLabel: LIFECYCLE_LABEL[status] ?? 'Announced',
  };
  if (nextStep)
    card.next = {
      stage: nextStep.stage,
      label: LIFECYCLE_LABEL[nextStep.stage],
      date: longDate(nextStep.date),
      when: relativeFuzzy(nextStep.date, today),
    };
  else if (now) card.since = { date: longDate(now.date), when: relativeFuzzy(now.date, today) };

  // The latest move of a date that is still ahead: the warning line.
  const moves = (history ?? []).filter(
    (h) => DATE_FIELD[h.field] && isFuzzy(h.from) && isFuzzy(h.to) && h.to.value > today,
  );
  const last = moves.at(-1);
  if (last && isFuzzy(last.from) && isFuzzy(last.to)) {
    const d = daysBetween(last.from.value, last.to.value);
    if (d !== 0)
      card.moved = `Announced ${DATE_FIELD[last.field]!.label} moved ${weeksText(d)} ${d > 0 ? 'later' : 'earlier'}`;
  }
  return card;
}

// ---- The change feed ----------------------------------------------------------------------------

export type ChangeKind = 'status' | 'date' | 'content';

export interface FeedEntry {
  /** Stable, so read state survives reloads. */
  id: string;
  itemId: string;
  product: string;
  kind: ChangeKind;
  /** ISO date (day), for sorting. */
  at: string;
  /** As shown: as precise as the source ("Dec 5", "Dec 2026", "Q1 2027"). */
  when: string;
  text: string;
  /** For content: who published it, and where. */
  origin?: 'microsoft' | 'community';
  src?: string;
  href?: string;
}

/** How far back the feed looks. */
export const FEED_DAYS = 365;
/** Entries newer than this, not yet marked read, count as new. */
export const UNREAD_DAYS = 14;

const REACHED: Partial<Record<Stage, string>> = {
  'private-preview': 'Entered private preview',
  'public-preview': 'Entered public preview',
  'rolling-out': 'Started rolling out',
  ga: 'Reached general availability',
  retiring: 'Retired',
};

const CONTENT_NAME: Record<ResourceLink['kind'], string> = {
  docs: 'documentation',
  training: 'training',
  sample: 'code sample',
  article: 'article',
  code: 'repository',
  qa: 'Q&A thread',
};

const domain = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

/**
 * One watched feature's changes, newest first: milestones reached (status), date changes recorded by
 * ingestion (dates), and related content published (new content). `links` should already be filtered
 * by the reader's source filters, so hidden sources never show up here or in alerts.
 */
export function feedOf(
  item: ItemSummary,
  today: string,
  history: PreviewItem['history'] = [],
  links: ResourceLink[] = [],
): FeedEntry[] {
  const from = new Date(t(today) - FEED_DAYS * DAY).toISOString().slice(0, 10);
  const inRange = (d: string) => d >= from && d <= today;
  const base = { itemId: item.id, product: item.title };
  const out: FeedEntry[] = [];

  // Status: each milestone reached in the window, on its own date.
  const reached = new Set<Stage>();
  for (const s of lifecycleOf(item, today)) {
    if (s.planned || !inRange(s.date.value) || !REACHED[s.stage]) continue;
    reached.add(s.stage);
    out.push({
      ...base,
      id: `${item.id}:s:${s.stage}`,
      kind: 'status',
      at: s.date.value,
      when: feedDateOf(s.date),
      text: REACHED[s.stage]!,
    });
  }
  // A stage change the source made without a milestone date (when it was seen).
  for (const h of history) {
    const at = h.at.slice(0, 10);
    if (h.field !== 'stage' || !inRange(at) || typeof h.to !== 'string') continue;
    const stage = h.to as Stage;
    if (reached.has(stage) || !REACHED[stage]) continue;
    reached.add(stage);
    out.push({
      ...base,
      id: `${item.id}:s:${stage}`,
      kind: 'status',
      at,
      when: feedDate(at),
      text: `${REACHED[stage]!} (as the source now says)`,
    });
  }

  // Dates: announced, moved, or withdrawn.
  for (const h of history) {
    const f = DATE_FIELD[h.field];
    const at = h.at.slice(0, 10);
    if (!f || !inRange(at)) continue;
    const a = isFuzzy(h.from) ? h.from : undefined;
    const b = isFuzzy(h.to) ? h.to : undefined;
    let text: string | undefined;
    if (a && b) text = `Announced ${f.label} moved from ${longDate(a)} to ${longDate(b)}`;
    else if (b)
      text = `${f.label === 'GA' ? 'GA' : f.label[0]!.toUpperCase() + f.label.slice(1)} announced for ${longDate(b)}`;
    else if (a) text = `Announced ${f.label} date withdrawn (was ${longDate(a)})`;
    if (text)
      out.push({
        ...base,
        id: `${item.id}:d:${h.field}:${h.at}`,
        kind: 'date',
        at,
        when: feedDate(at),
        text,
      });
  }

  // New content.
  for (const l of links) {
    const at = l.date?.slice(0, 10);
    if (!at || !inRange(at)) continue;
    const who = l.origin === 'community' ? 'community ' : '';
    out.push({
      ...base,
      id: `${item.id}:c:${l.url}`,
      kind: 'content',
      at,
      when: feedDate(at),
      text: `New ${who}${CONTENT_NAME[l.kind]}: ${l.title}`,
      origin: l.origin,
      src: domain(l.url),
      href: l.url,
    });
  }
  return out.sort((x, y) => y.at.localeCompare(x.at) || x.id.localeCompare(y.id));
}

export function isUnread(e: FeedEntry, read: ReadonlySet<string>, today: string): boolean {
  return !read.has(e.id) && daysBetween(e.at, today) <= UNREAD_DAYS;
}

/** Which alert rule an entry falls under (alerts are only sent for switched-on rules). */
export function ruleOf(e: FeedEntry): RuleId {
  if (e.kind === 'date') return 'dates';
  if (e.kind === 'content') return e.origin === 'community' ? 'community' : 'msdocs';
  return 'status';
}
