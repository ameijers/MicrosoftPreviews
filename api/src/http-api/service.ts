// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import {
  isResourceTracked,
  matchesFilter,
  primaryDate,
  productsOf,
  similarityKind,
  PRODUCT_FAMILIES,
  SOURCES,
  STAGE_ORDER,
  type ChangeEvent,
  type ItemFilter,
  type ItemSummary,
  type ProductFamily,
  type ProductNode,
  type RelatedItem,
  type RelationsGraph,
  type TopicsFile,
  type TopicsResponse,
  type ResourceIndex,
  type ResourceLink,
  type ResourcesResponse,
  type SourceId,
  type SourceInfo,
  type SourcesResponse,
  type Stage,
} from '@radar/shared';
import { isIncremental, SOURCE_ENDPOINTS } from '../adapters/catalog.js';
import type { RelationsStore } from '../relations/store.js';
import { selectLinks } from '../resources/select.js';
import type { ResourceSet, ResourcesStore } from '../resources/store.js';
import type { ItemStore } from '../storage/types.js';

export interface ApiResponse {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
}

export interface ApiServiceOptions {
  /** How long summaries are served from memory before checking the store's version. */
  cacheTtlMs?: number;
  now?: () => Date;
  /** For /api/graph and /api/items/{id}/related. */
  relations?: RelationsStore;
  /** For /api/items/{id}/resources. */
  resources?: ResourcesStore;
  /** For /api/sources: which sources this deployment ingests, and how often. */
  ingestion?: { enabled: SourceId[]; intervalHours: number; fullSyncDays: number };
}

/** Builds the /api/sources body: every known source, enabled ones first, in ingestion order. */
export function describeSources(
  states: {
    id: SourceId;
    lastAttempt?: string;
    lastSuccess?: string;
    lastFull?: string;
    lastError?: string;
  }[],
  items: ItemSummary[],
  ingestion: NonNullable<ApiServiceOptions['ingestion']>,
): SourcesResponse {
  const counts = new Map<SourceId, number>();
  for (const i of items) counts.set(i.source, (counts.get(i.source) ?? 0) + 1);
  const byId = new Map(states.map((s) => [s.id, s]));
  const ids = (Object.keys(SOURCES) as SourceId[]).sort(
    (a, b) => rank(ingestion.enabled, a) - rank(ingestion.enabled, b),
  );
  const sources = ids.map((id): SourceInfo => {
    const { label, homepage, description, method } = SOURCES[id];
    const s = byId.get(id);
    return {
      id,
      label,
      homepage,
      description,
      method,
      endpoints: SOURCE_ENDPOINTS[id],
      enabled: ingestion.enabled.includes(id),
      incremental: isIncremental(id),
      itemCount: counts.get(id) ?? 0,
      ...(s?.lastAttempt ? { lastAttempt: s.lastAttempt } : {}),
      ...(s?.lastSuccess ? { lastSuccess: s.lastSuccess } : {}),
      ...(s?.lastFull ? { lastFull: s.lastFull } : {}),
      ...(s?.lastError ? { lastError: s.lastError } : {}),
    };
  });
  return { intervalHours: ingestion.intervalHours, fullSyncDays: ingestion.fullSyncDays, sources };
}

/** Related items shown in the drawer must be at least this similar. */
export const RELATED_MIN_SCORE = 0.5;

/** Below this many own links, an item also shows what was found for similar items. */
const FEW_LINKS = 3;
/** Neighbours must be at least this similar to lend their links. */
const SIMILAR_LINKS_SCORE = 0.6;

/**
 * The /api/items/{id}/resources body. Untracked items (GA, old or not active) get nothing. An item with
 * few links of its own also gets links from its closest neighbours that have some: content about
 * earlier or similar work is often all there is for something brand new.
 */
export function describeResources(
  item: ItemSummary,
  set: ResourceSet | undefined,
  graph: RelationsGraph | undefined,
  byId: Map<string, ItemSummary>,
  today: string,
): ResourcesResponse {
  if (!isResourceTracked(item, today)) return { tracked: false, links: [], similar: [] };
  const rec = set?.items[item.id];
  // Applied again here so a stricter cutoff takes effect without waiting for the next search.
  const links = selectLinks(rec?.links ?? []);
  const similar: ResourcesResponse['similar'] = [];
  if (rec && links.length < FEW_LINKS && graph && set) {
    const seen = new Set(links.map((l) => l.url));
    for (const n of relatedItems(graph, item.id, byId, SIMILAR_LINKS_SCORE)) {
      const theirs = selectLinks(set.items[n.id]?.links ?? [])
        .filter((l: ResourceLink) => !seen.has(l.url))
        .slice(0, 3);
      if (!theirs.length) continue;
      theirs.forEach((l) => seen.add(l.url));
      similar.push({ id: n.id, title: n.title, score: n.score, links: theirs });
      if (similar.length === 3) break;
    }
  }
  return { tracked: true, ...(rec ? { checkedAt: rec.checkedAt } : {}), links, similar };
}

const domainOf = (url: string) => {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
};

/** Every item's shown links, reduced to kind, site and origin (for the filter counts). */
export function describeResourceIndex(set: ResourceSet | undefined): ResourceIndex {
  const items: ResourceIndex['items'] = {};
  for (const [id, rec] of Object.entries(set?.items ?? {})) {
    const links = selectLinks(rec.links);
    if (links.length)
      items[id] = links.map((l) => [l.kind, domainOf(l.url), l.origin === 'microsoft' ? 1 : 0]);
  }
  return { ...(set ? { updatedAt: set.updatedAt } : {}), items };
}

/** The related items for one item: its graph neighbours that are still listed, best first. */
export function relatedItems(
  graph: RelationsGraph,
  id: string,
  byId: Map<string, ItemSummary>,
  minScore = RELATED_MIN_SCORE,
): RelatedItem[] {
  const i = graph.ids.indexOf(id);
  const self = byId.get(id);
  if (i === -1 || !self) return [];
  const pairs = graph.neighbors[i] ?? [];
  const out: RelatedItem[] = [];
  for (let p = 0; p < pairs.length; p += 2) {
    const other = byId.get(graph.ids[pairs[p]!]!);
    const score = pairs[p + 1]! / 1000;
    if (!other || score < minScore) continue;
    out.push({
      id: other.id,
      title: other.title,
      source: other.source,
      productFamily: other.productFamily,
      products: other.products,
      stage: other.stage,
      kind: similarityKind(self, other, score),
      score,
    });
  }
  return out;
}

const rank = (enabled: SourceId[], id: SourceId) => {
  const i = enabled.indexOf(id);
  return i === -1 ? Number.MAX_SAFE_INTEGER : i;
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DEFAULT_LIMIT = 5000;
const MAX_LIMIT = 20000;
const CACHE_HEADERS = { 'Cache-Control': 'public, max-age=300' };

class BadRequest extends Error {}

const csv = (q: URLSearchParams, name: string) =>
  (q.get(name) ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

function oneOf<T extends string>(values: string[], allowed: readonly T[], name: string): T[] {
  const bad = values.filter((v) => !allowed.includes(v as T));
  if (bad.length) throw new BadRequest(`Unknown ${name}: ${bad.join(', ')}`);
  return values as T[];
}

function date(q: URLSearchParams, name: string): string | undefined {
  const v = q.get(name);
  if (!v) return undefined;
  if (!ISO_DATE.test(v) || Number.isNaN(Date.parse(v))) throw new BadRequest(`${name} must be YYYY-MM-DD`);
  return v;
}

/** Parses GET /api/items query parameters into a filter. */
export function parseItemQuery(q: URLSearchParams): { filter: ItemFilter; limit: number } {
  const families = oneOf(csv(q, 'families'), PRODUCT_FAMILIES, 'family');
  const products = csv(q, 'products').filter((p) => p.includes('::'));
  const from = date(q, 'from');
  const to = date(q, 'to');
  if (from && to && from >= to) throw new BadRequest('from must be before to');
  const limit = Math.min(Number(q.get('limit') ?? DEFAULT_LIMIT) || DEFAULT_LIMIT, MAX_LIMIT);
  const text = q.get('q')?.trim().slice(0, 200);

  const filter: ItemFilter = {
    selection: [...families, ...products],
    stages: oneOf(csv(q, 'stages'), STAGE_ORDER, 'stage') as Stage[],
    sources: oneOf(csv(q, 'sources'), Object.keys(SOURCES) as SourceId[], 'source'),
    kinds: oneOf(csv(q, 'kinds'), ['roadmap', 'announcement'] as const, 'kind'),
    clouds: csv(q, 'clouds'),
    ...(text ? { q: text } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    includeUndated: q.get('undated') !== 'false',
  };
  return { filter, limit };
}

/** Sorts by the item's next milestone; undated items last. */
export function compareSummaries(a: ItemSummary, b: ItemSummary): number {
  const da = primaryDate(a)?.value ?? '9999';
  const db = primaryDate(b)?.value ?? '9999';
  return da.localeCompare(db) || a.title.localeCompare(b.title);
}

export function buildProductTree(items: ItemSummary[]): ProductNode[] {
  const families = new Map<ProductFamily, Map<string, number>>();
  const totals = new Map<ProductFamily, number>();
  for (const item of items) {
    totals.set(item.productFamily, (totals.get(item.productFamily) ?? 0) + 1);
    const products = families.get(item.productFamily) ?? new Map<string, number>();
    families.set(item.productFamily, products);
    for (const p of productsOf(item)) products.set(p, (products.get(p) ?? 0) + 1);
  }
  return PRODUCT_FAMILIES.filter((f) => totals.has(f)).map((family) => ({
    family,
    count: totals.get(family)!,
    products: [...families.get(family)!.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  }));
}

/**
 * The HTTP API, independent of Azure Functions so the dev server and tests can call it directly.
 * Summaries are cached in memory and refreshed when the store's version marker changes.
 */
export function createApiService(store: ItemStore, opts: ApiServiceOptions = {}) {
  const ttl = opts.cacheTtlMs ?? 60_000;
  const now = opts.now ?? (() => new Date());
  let cache:
    { items: ItemSummary[]; version: string; checkedAt: number; products: ProductNode[] } | undefined;
  let loading: Promise<NonNullable<typeof cache>> | undefined;

  async function summaries() {
    const t = now().getTime();
    if (cache && t - cache.checkedAt < ttl) return cache;
    loading ??= (async () => {
      try {
        const version = await store.getVersion();
        if (cache && cache.version === version) {
          cache.checkedAt = t;
          return cache;
        }
        const items = (await store.loadSummaries()).sort(compareSummaries);
        cache = { items, version, checkedAt: t, products: buildProductTree(items) };
        return cache;
      } finally {
        loading = undefined;
      }
    })();
    return loading;
  }

  // The graph changes only after a relations run, so it is re-read at most every few minutes.
  const graphTtl = Math.max(ttl, 5 * 60_000);
  let graphCache: { graph?: RelationsGraph; at: number; index: Map<string, number> } | undefined;
  async function loadGraph() {
    const t = now().getTime();
    if (!graphCache || t - graphCache.at > graphTtl) {
      const graph = await opts.relations?.loadGraph();
      graphCache = {
        ...(graph ? { graph } : {}),
        at: t,
        index: new Map(graph?.ids.map((id, i) => [id, i]) ?? []),
      };
    }
    return graphCache;
  }

  // Topics change only after a relations run, like the graph.
  let topicsCache: { file?: TopicsFile; at: number } | undefined;
  async function loadTopics() {
    const t = now().getTime();
    if (!topicsCache || t - topicsCache.at > graphTtl) {
      const file = await opts.relations?.loadTopics();
      topicsCache = { ...(file ? { file } : {}), at: t };
    }
    return topicsCache.file;
  }

  // Links change only after a resources run, so they are re-read at most every few minutes.
  let resourcesCache: { set?: ResourceSet; at: number } | undefined;
  async function loadResources() {
    const t = now().getTime();
    if (!resourcesCache || t - resourcesCache.at > graphTtl) {
      const set = await opts.resources?.load();
      resourcesCache = { ...(set ? { set } : {}), at: t };
    }
    return resourcesCache.set;
  }

  const handle = async (fn: () => Promise<ApiResponse>): Promise<ApiResponse> => {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof BadRequest) return { status: 400, body: { error: e.message } };
      throw e;
    }
  };

  return {
    items: (query: URLSearchParams) =>
      handle(async () => {
        const { filter, limit } = parseItemQuery(query);
        const { items, version } = await summaries();
        const matched = items.filter((i) => matchesFilter(i, filter));
        return {
          status: 200,
          headers: { ...CACHE_HEADERS, ETag: `"${version}"` },
          body: { total: matched.length, truncated: matched.length > limit, items: matched.slice(0, limit) },
        };
      }),

    item: (id: string) =>
      handle(async () => {
        if (!/^[0-9a-f]{16}$/.test(id)) return { status: 404, body: { error: 'Not found' } };
        const item = await store.getItem(id);
        return item
          ? { status: 200, headers: CACHE_HEADERS, body: item }
          : { status: 404, body: { error: 'Not found' } };
      }),

    graph: () =>
      handle(async () => {
        const { graph } = await loadGraph();
        if (!graph) return { status: 404, body: { error: 'The relations map has not been built yet' } };
        return { status: 200, headers: { 'Cache-Control': 'public, max-age=600' }, body: graph };
      }),

    related: (id: string) =>
      handle(async () => {
        if (!/^[0-9a-f]{16}$/.test(id)) return { status: 404, body: { error: 'Not found' } };
        const [{ graph }, { items }] = await Promise.all([loadGraph(), summaries()]);
        const byId = new Map(items.map((i) => [i.id, i]));
        return {
          status: 200,
          headers: CACHE_HEADERS,
          body: {
            available: Boolean(graph),
            ...(graph ? { generatedAt: graph.generatedAt } : {}),
            items: graph ? relatedItems(graph, id, byId) : [],
          },
        };
      }),

    topics: () =>
      handle(async () => {
        const [file, { items }] = await Promise.all([loadTopics(), summaries()]);
        const listed = new Set(items.map((i) => i.id));
        // Members removed since the topics were built are left out; a topic left too small goes.
        const topics = (file?.topics ?? [])
          .map((t) => ({ ...t, members: t.members.filter((id) => listed.has(id)) }))
          .filter((t) => t.members.length >= 3);
        const body: TopicsResponse = {
          available: Boolean(file),
          ...(file ? { generatedAt: file.generatedAt } : {}),
          topics,
        };
        return { status: 200, headers: { 'Cache-Control': 'public, max-age=600' }, body };
      }),

    resourceIndex: () =>
      handle(async () => {
        const set = await loadResources();
        return { status: 200, headers: CACHE_HEADERS, body: describeResourceIndex(set) };
      }),

    resources: (id: string) =>
      handle(async () => {
        if (!/^[0-9a-f]{16}$/.test(id)) return { status: 404, body: { error: 'Not found' } };
        const [set, { graph }, { items }] = await Promise.all([loadResources(), loadGraph(), summaries()]);
        const byId = new Map(items.map((i) => [i.id, i]));
        const item = byId.get(id);
        if (!item) return { status: 404, body: { error: 'Not found' } };
        const today = now().toISOString().slice(0, 10);
        return {
          status: 200,
          headers: CACHE_HEADERS,
          body: describeResources(item, set, graph, byId, today),
        };
      }),

    products: () =>
      handle(async () => ({ status: 200, headers: CACHE_HEADERS, body: (await summaries()).products })),

    changes: (query: URLSearchParams) =>
      handle(async () => {
        const days = Math.min(Math.max(Number(query.get('days') ?? 7) || 7, 1), 90);
        const since = query.get('since') ?? new Date(now().getTime() - days * 86_400_000).toISOString();
        if (Number.isNaN(Date.parse(since))) throw new BadRequest('since must be an ISO date');
        const limit = Math.min(Number(query.get('limit') ?? 100) || 100, 500);
        const types = csv(query, 'types') as ChangeEvent['type'][];
        const changes = await store.listChanges({
          since: new Date(since).toISOString(),
          limit,
          ...(types.length ? { types } : {}),
        });
        return { status: 200, headers: { 'Cache-Control': 'public, max-age=300' }, body: { since, changes } };
      }),

    sources: () =>
      handle(async () => {
        const [states, { items }] = await Promise.all([store.listSourceStates(), summaries()]);
        const ingestion = opts.ingestion ?? {
          enabled: states.map((s) => s.id),
          intervalHours: 6,
          fullSyncDays: 7,
        };
        return {
          status: 200,
          headers: { 'Cache-Control': 'public, max-age=300' },
          body: describeSources(states, items, ingestion),
        };
      }),

    health: () =>
      handle(async () => ({
        status: 200,
        body: { ok: true, storage: store.kind, version: await store.getVersion() },
      })),
  };
}

export type ApiService = ReturnType<typeof createApiService>;
