// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import {
  addQuarters,
  matchesFilter,
  quarterStart,
  STAGE_ORDER,
  type ItemSummary,
  type Stage,
} from '@radar/shared';
import {
  CLOUDS,
  cloudValues,
  familyValues,
  isEmpty,
  passes,
  type FacetGroup,
  type Skip,
  type Tri,
} from './facets';

/**
 * Everything the user can set, shared by every view and kept in the URL (design/DESIGN.md §2.6), so
 * a view can be saved and shared. The view itself is the path.
 */
export const VIEWS = ['quarter', 'compare', 'timeline', 'topics', 'relations', 'watchlist'] as const;
export type View = (typeof VIEWS)[number];

export const VIEW_PATHS: Record<View, string> = {
  quarter: '/',
  compare: '/compare',
  timeline: '/timeline',
  topics: '/topics',
  relations: '/relations',
  watchlist: '/watchlist',
};

export function viewOf(path: string): View | undefined {
  const p = path.replace(/\/+$/, '') || '/';
  return VIEWS.find((v) => VIEW_PATHS[v] === p);
}
export type ColorBy = 'stage' | 'milestone';
export type Lanes = 'family' | 'status';
/** Timeline zoom: how many months fit the visible width (6 to 60). */
export type Zoom = number;
export const ZOOM_MIN = 6;
export const ZOOM_MAX = 60;
export const ZOOM_DEFAULT = 24;
const LEGACY_ZOOM: Record<string, number> = { '5y': 60, '2y': 24, '1y': 12 };

/** Months from the URL; links from before the slider used 5y, 2y and 1y. */
export function parseZoom(v: string | null): Zoom {
  if (v === null) return ZOOM_DEFAULT;
  const n = LEGACY_ZOOM[v] ?? Number(v);
  return Number.isFinite(n) ? Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, n))) : ZOOM_DEFAULT;
}

export interface ViewState {
  /** Lifecycle status, product family (and product), related content type. */
  st: FacetGroup;
  fam: FacetGroup;
  rel: FacetGroup;
  /** Cloud (tenant type): Worldwide, GCC, GCC High, DoD, or "none" when the source doesn't say. */
  cl: FacetGroup;
  /** Related content from Microsoft only. */
  ms: boolean;
  /** Hidden source domains of related content. */
  hide: string[];
  /** Only items from these sources (the Sources page links here). */
  src: string[];
  q: string;
  /** First day of the quarter shown in the Quarter view. */
  quarter: string;
  /** The two quarters the Compare view sets side by side (first days). */
  qa: string;
  qb: string;
  lanes: Lanes;
  zoom: Zoom;
  /** The selected item (detail panel). */
  item?: string;
  /** The open topic (Topics view). */
  topic?: string;
  /** Relations: the experimental 3D map instead of the neighbourhood. */
  map?: '3d';
}

/** The axis of the timeline and the quarters you can page through. */
export const FIRST_QUARTER = '2024-01-01';
export const LAST_QUARTER = '2028-10-01';
export const DATA_FROM = '2024-01-01';
export const DATA_TO = '2028-12-31';

const ISO_QUARTER = /^(\d{4})-(0[147]|10)-01$/;
const ITEM_ID = /^[0-9a-f]{16}$/;
/** Topic ids: "t" and hex, with an "x" added in the rare case two ids collide. */
const TOPIC_ID = /^t[0-9a-f]{11}x*$/;

const todayIso = (now: Date) => now.toISOString().slice(0, 10);

const clampQuarter = (q: string) => (q < FIRST_QUARTER ? FIRST_QUARTER : q > LAST_QUARTER ? LAST_QUARTER : q);

function currentQuarter(now: Date): string {
  return clampQuarter(quarterStart(todayIso(now)));
}

/** Compare starts with the same quarter a year earlier, as in the design. */
const yearBefore = (now: Date) => clampQuarter(addQuarters(quarterStart(todayIso(now)), -4));

/** "2026-Q4" in the URL ↔ "2026-10-01" in the state. */
const quarterParam = (q: string) => `${q.slice(0, 4)}-Q${(Number(q.slice(5, 7)) - 1) / 3 + 1}`;
function parseQuarter(v: string | null): string | undefined {
  const m = /^(\d{4})-Q([1-4])$/.exec(v ?? '');
  if (!m) return undefined;
  const q = `${m[1]}-${String((Number(m[2]) - 1) * 3 + 1).padStart(2, '0')}-01`;
  return ISO_QUARTER.test(q) && q >= FIRST_QUARTER && q <= LAST_QUARTER ? q : undefined;
}

/** `fam=Azure&fam=-Windows`: one parameter per value, "-" in front when excluded. */
function readGroup(p: URLSearchParams, name: string, valid: (v: string) => boolean): FacetGroup {
  const g: FacetGroup = {};
  for (const raw of p.getAll(name)) {
    const ex = raw.startsWith('-');
    const v = ex ? raw.slice(1) : raw;
    if (v && valid(v)) g[v] = ex ? -1 : 1;
  }
  return g;
}

function writeGroup(p: URLSearchParams, name: string, g: FacetGroup) {
  for (const [v, t] of Object.entries(g)) p.append(name, (t === -1 ? '-' : '') + v);
}

const validStage = (v: string) => STAGE_ORDER.includes(v as Stage);
const validRel = (v: string) => ['docs', 'blog', 'code', 'community'].includes(v);
const validFam = (v: string) => v.length <= 200;
const validCloud = (v: string) => CLOUDS.some((c) => c.id === v);

export function parseState(search: string, now = new Date()): ViewState {
  const p = new URLSearchParams(search);
  const item = p.get('item') ?? '';
  const topic = p.get('topic') ?? '';
  return {
    st: readGroup(p, 'st', validStage),
    fam: readGroup(p, 'fam', validFam),
    rel: readGroup(p, 'rel', validRel),
    cl: readGroup(p, 'cl', validCloud),
    ms: p.get('ms') === '1',
    hide: p
      .getAll('hide')
      .filter((d) => /^[a-z0-9.-]{3,100}$/.test(d))
      .slice(0, 50),
    src: p
      .getAll('src')
      .filter((d) => /^[a-z0-9-]{2,40}$/.test(d))
      .slice(0, 20),
    q: (p.get('q') ?? '').slice(0, 200),
    quarter: parseQuarter(p.get('quarter')) ?? currentQuarter(now),
    qa: parseQuarter(p.get('qa')) ?? yearBefore(now),
    qb: parseQuarter(p.get('qb')) ?? currentQuarter(now),
    lanes: p.get('lanes') === 'status' ? 'status' : 'family',
    zoom: parseZoom(p.get('zoom')),
    ...(ITEM_ID.test(item) ? { item } : {}),
    ...(TOPIC_ID.test(topic) ? { topic } : {}),
    ...(p.get('map') === '3d' ? { map: '3d' as const } : {}),
  };
}

/** Only non-default values go into the URL, to keep links short. */
export function serializeState(s: ViewState, now = new Date()): string {
  const p = new URLSearchParams();
  writeGroup(p, 'st', s.st);
  writeGroup(p, 'fam', s.fam);
  writeGroup(p, 'rel', s.rel);
  writeGroup(p, 'cl', s.cl);
  if (s.ms) p.set('ms', '1');
  for (const d of s.hide) p.append('hide', d);
  for (const d of s.src) p.append('src', d);
  if (s.q) p.set('q', s.q);
  if (s.quarter !== currentQuarter(now)) p.set('quarter', quarterParam(s.quarter));
  if (s.qa !== yearBefore(now)) p.set('qa', quarterParam(s.qa));
  if (s.qb !== currentQuarter(now)) p.set('qb', quarterParam(s.qb));
  if (s.lanes !== 'family') p.set('lanes', s.lanes);
  if (s.zoom !== ZOOM_DEFAULT) p.set('zoom', String(s.zoom));
  if (s.item) p.set('item', s.item);
  if (s.topic) p.set('topic', s.topic);
  if (s.map) p.set('map', s.map);
  const out = p.toString().replace(/%3A/g, ':');
  return out ? `?${out}` : '';
}

/** True when no filter and no search is applied (quarter and selection don't count). */
export const noFilters = (s: ViewState) =>
  isEmpty(s.st) &&
  isEmpty(s.fam) &&
  isEmpty(s.rel) &&
  isEmpty(s.cl) &&
  !s.ms &&
  s.hide.length === 0 &&
  s.src.length === 0 &&
  !s.q;

/**
 * Item-level filtering for views that show items rather than milestones. `skip` leaves one group out,
 * which is how each facet's own count is computed.
 */
export function itemPasses(item: ItemSummary, s: ViewState, skip?: Skip): boolean {
  if (skip !== 'st' && !passes(s.st, item.stage)) return false;
  if (skip !== 'fam' && !passes(s.fam, familyValues(item))) return false;
  if (skip !== 'cl' && !passes(s.cl, cloudValues(item))) return false;
  if (s.src.length && !s.src.includes(item.source)) return false;
  return !s.q || matchesFilter(item, { q: s.q });
}

/**
 * Links from before the redesign (`?sel=…&stages=…&view=timeline`) and the last view stored by that
 * version: their filters become include filters and the view becomes the path.
 */
export function migrateLegacy(path: string, search: string): string | undefined {
  const p = new URLSearchParams(search);
  if (!['sel', 'stages', 'view', 'sources', 'kinds', 'from', 'to'].some((k) => p.has(k))) return undefined;
  const out = new URLSearchParams();
  for (const [k, v] of p)
    if (!['sel', 'stages', 'view', 'sources', 'kinds', 'from', 'to'].includes(k)) out.append(k, v);
  const add = (name: string, values: string[], t: Tri = 1) =>
    values.filter(Boolean).forEach((v) => out.append(name, (t === -1 ? '-' : '') + v));
  add('fam', (p.get('sel') ?? '').split(','));
  add('st', (p.get('stages') ?? '').split(',').filter(validStage));
  add('src', (p.get('sources') ?? '').split(','));
  const view = p.get('view');
  const target =
    view === 'timeline'
      ? '/timeline'
      : view === 'map'
        ? '/relations'
        : path.startsWith('/item/')
          ? path
          : '/';
  const qs = out.toString().replace(/%3A/g, ':');
  return `${target}${qs ? `?${qs}` : ''}`;
}
