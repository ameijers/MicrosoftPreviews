// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import {
  isResourceTracked,
  latestDate,
  type ItemResources,
  type ItemSummary,
  type ResourceLink,
  type ResourceProviderId,
  type Stage,
} from '@radar/shared';
import type { Logger } from '../adapters/types.js';
import { itemText } from '../relations/build.js';
import type { Embedder } from '../relations/embedder.js';
import type { RelationsStore } from '../relations/store.js';
import type { ItemStore } from '../storage/types.js';
import type { Candidate, Provider } from './providers.js';
import { searchTerms } from './query.js';
import { selectLinks } from './select.js';
import type { ResourceSet, ResourcesStore } from './store.js';

export { KIND_CAPS, MIN_SCORE, selectLinks } from './select.js';

/**
 * Collects "learn more" links for active items: every provider is searched with the feature's title
 * and product, and each hit is scored against the feature's own description with the same embedding
 * model as the 3D map. Only close matches are kept, a few per kind, so what's shown is about the
 * feature rather than merely sharing a word with it.
 */

const REFRESH_DAYS = 7;
/** Features with nothing yet are looked at more often: content appears quickly after a preview starts. */
const EMPTY_REFRESH_DAYS = 3;
const SAVE_EVERY = 20;

const STAGE_PRIORITY: Partial<Record<Stage, number>> = {
  'rolling-out': 0,
  'public-preview': 1,
  'private-preview': 2,
  planned: 3,
};

export interface ResourcesOptions {
  store: ItemStore;
  relations: RelationsStore;
  resources: ResourcesStore;
  providers: Provider[];
  /** Loaded only when something needs checking. */
  embedder: () => Promise<Embedder>;
  logger: Logger;
  now?: () => Date;
  /** Stop starting new items after this long; the rest continue on the next run. */
  timeBudgetMs?: number;
  /** At most this many items in this run. */
  limit?: number;
  /** Check these items now, whatever their schedule (still only tracked ones). */
  ids?: string[];
}

export interface ResourcesResult {
  tracked: number;
  checked: number;
  /** Items checked in this run that got at least one link. */
  withLinks: number;
  /** Tracked items still due after this run. */
  pending: number;
  removed: number;
  durationMs: number;
}

const DAY = 86_400_000;

/** One key per page: no fragment or tracking query, no trailing slash, lower-case host. */
export function normalizeUrl(url: string): string {
  try {
    const u = new URL(url);
    u.hash = '';
    for (const k of [...u.searchParams.keys()]) if (/^utm_|^wt\.|^ocid$/i.test(k)) u.searchParams.delete(k);
    return `${u.protocol}//${u.hostname.toLowerCase()}${u.pathname.replace(/\/+$/, '')}${u.search}`;
  } catch {
    return url;
  }
}

export function isDue(
  item: ItemSummary,
  rec: ItemResources | undefined,
  available: ResourceProviderId[],
  now: Date,
): boolean {
  if (!rec) return true;
  if (rec.version !== item.lastModified) return true;
  if (available.some((p) => !rec.providers.includes(p))) return true;
  const age = now.getTime() - Date.parse(rec.checkedAt);
  return age > (rec.links.length ? REFRESH_DAYS : EMPTY_REFRESH_DAYS) * DAY;
}

const dot = (a: Float32Array, b: Float32Array) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
};

export async function runResources(opts: ResourcesOptions): Promise<ResourcesResult> {
  const { store, logger } = opts;
  const now = opts.now ?? (() => new Date());
  const started = now();
  const today = started.toISOString().slice(0, 10);
  const budget = opts.timeBudgetMs ?? Number.POSITIVE_INFINITY;

  const all = await store.loadSummaries();
  const tracked = all.filter((i) => isResourceTracked(i, today));
  const trackedIds = new Set(tracked.map((i) => i.id));
  const set: ResourceSet = (await opts.resources.load()) ?? { updatedAt: started.toISOString(), items: {} };

  // Items that left the scope (went GA, got old or were removed) lose their links.
  let removed = 0;
  for (const id of Object.keys(set.items))
    if (!trackedIds.has(id)) {
      delete set.items[id];
      removed++;
    }

  const available = () => opts.providers.filter((p) => !p.exhausted()).map((p) => p.id);
  const forced = new Set(opts.ids ?? []);
  const queue = tracked
    .filter((i) => forced.has(i.id) || isDue(i, set.items[i.id], available(), started))
    .sort((a, b) => {
      const fa = forced.has(a.id) ? 0 : 1;
      const fb = forced.has(b.id) ? 0 : 1;
      const na = set.items[a.id] ? 1 : 0;
      const nb = set.items[b.id] ? 1 : 0;
      return (
        fa - fb ||
        na - nb ||
        (STAGE_PRIORITY[a.stage] ?? 9) - (STAGE_PRIORITY[b.stage] ?? 9) ||
        latestDate(b).localeCompare(latestDate(a))
      );
    });

  let checked = 0;
  let withLinks = 0;
  if (queue.length) {
    const embedder = await opts.embedder();
    // Feature vectors come from the 3D map's embeddings when the item has one.
    const vectors = await opts.relations.loadVectors();
    const row = new Map(vectors?.ids.map((id, i) => [id, i]) ?? []);
    const vectorOf = async (item: ItemSummary): Promise<Float32Array> => {
      const i = row.get(item.id);
      if (
        vectors &&
        vectors.model === embedder.model &&
        i !== undefined &&
        vectors.versions[i] === item.lastModified
      ) {
        const v = new Float32Array(vectors.dims);
        let norm = 0;
        for (let d = 0; d < vectors.dims; d++) {
          v[d] = vectors.data[i * vectors.dims + d]! / 127;
          norm += v[d]! * v[d]!;
        }
        norm = Math.sqrt(norm) || 1;
        for (let d = 0; d < v.length; d++) v[d]! /= norm;
        return v;
      }
      const full = await store.getItem(item.id);
      return (
        await embedder.embed([full ? itemText(full) : `${item.title}. ${item.products.join(', ')}`])
      )[0]!;
    };

    for (const item of queue) {
      if (now().getTime() - started.getTime() > budget) break;
      if (opts.limit !== undefined && checked >= opts.limit) break;
      const terms = searchTerms(item);
      const providers = opts.providers.filter((p) => !p.exhausted());
      const settled = await Promise.all(
        providers.map((p) =>
          p.search(terms).then(
            (hits) => ({ p, hits, ok: !p.exhausted() }),
            (e: unknown) => {
              logger.warn('resource search failed', {
                provider: p.id,
                id: item.id,
                error: e instanceof Error ? e.message : String(e),
              });
              return { p, hits: [] as Candidate[], ok: false };
            },
          ),
        ),
      );

      const own = item.sourceUrl ? normalizeUrl(item.sourceUrl) : '';
      const seen = new Set<string>();
      const candidates: Candidate[] = [];
      for (const { hits } of settled)
        for (const c of hits) {
          const key = normalizeUrl(c.url);
          if (key === own || seen.has(key)) continue;
          seen.add(key);
          candidates.push(c);
        }

      let scored: ResourceLink[] = [];
      if (candidates.length) {
        const [feature, embedded] = await Promise.all([
          vectorOf(item),
          embedder.embed(candidates.map((c) => `${c.title}. ${c.excerpt ?? ''}`)),
        ]);
        scored = candidates.map((c, k) => ({
          ...c,
          score: Math.round(dot(feature, embedded[k]!) * 1000) / 1000,
        }));
      }

      // A provider that didn't answer this time keeps the links it gave last time.
      const answered = settled.filter((s) => s.ok).map((s) => s.p.id);
      const previous = set.items[item.id];
      const kept = previous?.links.filter((l) => !answered.includes(l.provider)) ?? [];
      const links = selectLinks([...scored.filter((l) => answered.includes(l.provider)), ...kept]);
      set.items[item.id] = {
        id: item.id,
        checkedAt: now().toISOString(),
        version: item.lastModified,
        providers: [
          ...new Set([...answered, ...(previous?.providers.filter((p) => !answered.includes(p)) ?? [])]),
        ],
        links,
      };
      checked++;
      if (links.length) withLinks++;
      if (checked % SAVE_EVERY === 0) {
        set.updatedAt = now().toISOString();
        await opts.resources.save(set);
        logger.info('resources progress', { checked, of: queue.length });
      }
    }
  }

  set.updatedAt = now().toISOString();
  if (checked || removed || queue.length === 0) await opts.resources.save(set);
  const pending = tracked.filter((i) => isDue(i, set.items[i.id], available(), now())).length;
  const result = {
    tracked: tracked.length,
    checked,
    withLinks,
    pending,
    removed,
    durationMs: now().getTime() - started.getTime(),
  };
  logger.info('resources done', { ...result });
  return result;
}
