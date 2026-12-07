// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import type { FacetGroup } from './facets';
import { readStored, writeStored } from './persist';
import type { ViewState } from './state';

/**
 * Saved views: a set of filters with a name. The design's presets are always there; views you save
 * are kept in this browser (the design leaves storage open, and there is no sign-in).
 */
export type Filters = Pick<ViewState, 'st' | 'fam' | 'rel' | 'cl' | 'ms' | 'hide' | 'src'>;

export interface SavedView {
  id: string;
  label: string;
  filters: Filters;
  preset?: boolean;
}

const none: Filters = { st: {}, fam: {}, rel: {}, cl: {}, ms: false, hide: [], src: [] };

export const PRESETS: SavedView[] = [
  { id: 'all', label: 'Everything', preset: true, filters: none },
  {
    id: 'previews',
    label: 'Previews to watch',
    preset: true,
    filters: { ...none, st: { 'private-preview': 1, 'public-preview': 1 } },
  },
  { id: 'ga', label: 'Newly generally available', preset: true, filters: { ...none, st: { ga: 1 } } },
  {
    id: 'cloud',
    label: 'Cloud & data, no community',
    preset: true,
    filters: { ...none, fam: { Windows: -1, Developer: -1, 'Microsoft 365': -1 }, rel: { community: -1 } },
  },
];

export const filtersOf = (s: ViewState): Filters => ({
  st: s.st,
  fam: s.fam,
  rel: s.rel,
  cl: s.cl,
  ms: s.ms,
  hide: s.hide,
  src: s.src,
});

const sameGroup = (a: FacetGroup, b: FacetGroup) => {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
};

export const sameFilters = (a: Filters, b: Filters) =>
  sameGroup(a.st, b.st) &&
  sameGroup(a.fam, b.fam) &&
  sameGroup(a.rel, b.rel) &&
  sameGroup(a.cl, b.cl) &&
  a.ms === b.ms &&
  a.hide.length === b.hide.length &&
  a.hide.every((h) => b.hide.includes(h)) &&
  a.src.length === b.src.length &&
  a.src.every((h) => b.src.includes(h));

const KEY = 'radar.savedViews';
const MAX = 20;

const isGroup = (v: unknown): v is FacetGroup =>
  typeof v === 'object' && v !== null && Object.values(v).every((x) => x === 1 || x === -1);

const isViews = (v: unknown): v is SavedView[] =>
  Array.isArray(v) &&
  v.every(
    (x: unknown) =>
      typeof x === 'object' &&
      x !== null &&
      typeof (x as SavedView).id === 'string' &&
      typeof (x as SavedView).label === 'string' &&
      isGroup((x as SavedView).filters?.st) &&
      isGroup((x as SavedView).filters?.fam) &&
      isGroup((x as SavedView).filters?.rel) &&
      typeof (x as SavedView).filters?.ms === 'boolean' &&
      Array.isArray((x as SavedView).filters?.hide),
  );

/** Views saved before the source and cloud filters existed have no `src` or `cl`. */
export const loadSavedViews = (): SavedView[] =>
  (readStored(KEY, isViews) ?? []).map((v) => ({
    ...v,
    filters: {
      ...v.filters,
      src: v.filters.src ?? [],
      cl: isGroup(v.filters.cl) ? v.filters.cl : {},
    },
  }));

export function addSavedView(views: SavedView[], label: string, filters: Filters): SavedView[] {
  const name = label.trim().slice(0, 60);
  if (!name) return views;
  const next = [
    ...views.filter((v) => v.label !== name),
    { id: `v${Date.now().toString(36)}`, label: name, filters },
  ].slice(-MAX);
  writeStored(KEY, next);
  return next;
}

export function removeSavedView(views: SavedView[], id: string): SavedView[] {
  const next = views.filter((v) => v.id !== id);
  writeStored(KEY, next);
  return next;
}
