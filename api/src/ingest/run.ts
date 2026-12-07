// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import type { ChangeEvent, PreviewItem, SourceId, SourceState } from '@radar/shared';
import type { Logger, SourceAdapter } from '../adapters/types.js';
import type { Enricher } from '../enrichment/index.js';
import type { HttpClient } from '../http/httpClient.js';
import type { ItemStore, SnapshotStore } from '../storage/types.js';
import { markRemoved, mergeItem } from './merge.js';
import { detectNewProducts, productKey } from './products.js';

export interface IngestOptions {
  adapters: SourceAdapter[];
  store: ItemStore;
  snapshots: SnapshotStore;
  http: HttpClient;
  logger: Logger;
  now?: () => Date;
  /** programs.json rules (on every mapped item) and the optional AI pass (on new/changed items only). */
  enrich?: Enricher;
  /** Ignore the minimum interval (manual runs). Never ignores politeness inside adapters. */
  force?: boolean;
  /** Force a full fetch even for incremental sources. */
  full?: boolean;
  /** Minimum time between fetches of one source. The spec says no more often than every 6 hours. */
  minIntervalHours?: number;
  /** Incremental sources get a full fetch (which also detects removals) this often. */
  fullSyncDays?: number;
}

export interface SourceRunResult {
  source: SourceId;
  status: 'ok' | 'skipped' | 'failed';
  reason?: string;
  full?: boolean;
  fetched?: number;
  written?: number;
  changes?: number;
  removed?: number;
  /** Product names seen for the first time in any source. */
  newProducts?: string[];
  requests?: number;
  durationMs?: number;
}

const HOUR = 3_600_000;
/** Incremental fetches overlap the previous run a little, so nothing slips between them. */
const OVERLAP_MS = HOUR;
/**
 * Slack on the minimum gap. Each source is checked against its own last start, which shifts by a few
 * seconds from run to run (the sources before it take more or less time). Without slack, a source that
 * starts a little earlier than last time is skipped by the next 6-hourly run and waits 12 hours.
 */
export const GAP_SLACK_MS = 10 * 60_000;
/** A full fetch that returns less than this share of the known items is treated as a glitch, not removals. */
const MIN_FULL_RATIO = 0.5;

/** Runs every adapter in turn (sequentially, to stay polite). One failing source never stops the others. */
export async function runIngestion(opts: IngestOptions): Promise<SourceRunResult[]> {
  const results: SourceRunResult[] = [];
  // Built once for the whole run (it reads every summary), and only if a source actually ingests.
  const knownProducts = lazyKnownProducts(opts.store);
  for (const adapter of opts.adapters) {
    results.push(await ingestSource(adapter, opts, knownProducts));
  }
  await opts.store.flush();
  return results;
}

/** Every product name already in the store (all sources), lower-cased. Loaded on first use. */
export function lazyKnownProducts(store: ItemStore): () => Promise<Set<string>> {
  let known: Promise<Set<string>> | undefined;
  return () =>
    (known ??= store
      .loadSummaries()
      .then((items) => new Set(items.flatMap((i) => i.products.map(productKey)))));
}

export async function ingestSource(
  adapter: SourceAdapter,
  opts: IngestOptions,
  knownProducts = lazyKnownProducts(opts.store),
): Promise<SourceRunResult> {
  const { store, logger } = opts;
  const now = opts.now ?? (() => new Date());
  const started = now();
  const startedIso = started.toISOString();
  const state: SourceState = (await store.getSourceState(adapter.id)) ?? { id: adapter.id };
  const minInterval = (opts.minIntervalHours ?? 6) * HOUR;

  if (
    !opts.force &&
    state.lastAttempt &&
    started.getTime() - Date.parse(state.lastAttempt) < minInterval - GAP_SLACK_MS
  ) {
    const reason = `last attempt ${state.lastAttempt} is within ${opts.minIntervalHours ?? 6} h`;
    logger.info('ingest skipped', { source: adapter.id, reason });
    return { source: adapter.id, status: 'skipped', reason };
  }

  const fullDue =
    !state.lastSuccess ||
    !state.lastFull ||
    started.getTime() - Date.parse(state.lastFull) > (opts.fullSyncDays ?? 7) * 24 * HOUR;
  const wantFull = opts.full || !adapter.incremental || fullDue;
  const since =
    wantFull || !state.lastSuccess ? undefined : new Date(Date.parse(state.lastSuccess) - OVERLAP_MS);

  await store.setSourceState({ ...state, lastAttempt: startedIso });
  try {
    const result = await adapter.fetch({
      http: opts.http,
      logger,
      ...(since ? { since } : {}),
      ...(state.marker ? { marker: state.marker } : {}),
    });
    const snapshot = await opts.snapshots.save(adapter.id, result.fetchedAt, result.raw, result.full);

    let mapped = adapter.map(result.raw, { now: started, logger });
    if (opts.enrich) mapped = await opts.enrich.rules(mapped, logger);

    const existing = new Map((await store.loadSource(adapter.id)).map((i) => [i.id, i]));
    // The very first load would otherwise produce thousands of "added" events.
    const recordAdded = Boolean(state.lastSuccess);

    let toWrite: PreviewItem[] = [];
    const changes: ChangeEvent[] = [];
    // Product names never seen before in any source. Same first-load rule as "added".
    const newProducts = detectNewProducts(mapped, await knownProducts(), {
      at: startedIso,
      source: adapter.id,
      record: recordAdded,
    });
    changes.push(...newProducts);
    for (const e of newProducts) {
      // Unmatched names default to "Microsoft 365", which is usually right (Loop, Planner, ...). The flag
      // makes the exceptions easy to find in the logs.
      logger.info('new product', {
        source: adapter.id,
        product: e.to,
        family: e.productFamily,
        ...(e.familyByFallback
          ? { familyByFallback: true, hint: 'no rule in productFamily.ts matched' }
          : {}),
      });
    }
    const previousFamily = new Map<string, string>();
    const seen = new Set<string>();

    for (const m of mapped) {
      if (seen.has(m.id)) continue; // a source listing the same item twice
      seen.add(m.id);
      const r = mergeItem(existing.get(m.id), m, startedIso, { recordAdded });
      if (r.changed) toWrite.push(r.item);
      changes.push(...r.changes);
      if (r.previousFamily) previousFamily.set(m.id, r.previousFamily);
    }

    let removed = 0;
    if (result.full) {
      const active = [...existing.values()].filter((i) => !i.removedAt);
      const missing = active.filter((i) => !seen.has(i.id));
      if (missing.length && seen.size < active.length * MIN_FULL_RATIO) {
        logger.warn('full fetch returned far fewer items than stored; not marking any as removed', {
          source: adapter.id,
          fetched: seen.size,
          stored: active.length,
        });
      } else {
        for (const item of missing) {
          const r = markRemoved(item, startedIso);
          toWrite.push(r.item);
          changes.push(...r.changes);
          removed++;
        }
      }
    }

    if (opts.enrich?.ai) toWrite = await opts.enrich.ai(toWrite, logger);
    await store.saveItems(toWrite, previousFamily);
    await store.addChanges(changes);
    const { lastError: _previousError, ...rest } = state;
    await store.setSourceState({
      ...rest,
      lastAttempt: startedIso,
      lastSuccess: startedIso,
      ...(result.full ? { lastFull: startedIso } : {}),
      ...(result.marker ? { marker: result.marker } : {}),
      itemCount:
        new Set(
          [...existing.values()]
            .filter((i) => !i.removedAt)
            .map((i) => i.id)
            .concat([...seen]),
        ).size - removed,
    });

    const out: SourceRunResult = {
      source: adapter.id,
      status: 'ok',
      full: result.full,
      fetched: mapped.length,
      written: toWrite.length,
      changes: changes.length,
      removed,
      ...(newProducts.length ? { newProducts: newProducts.map((e) => String(e.to)) } : {}),
      requests: result.requests,
      durationMs: now().getTime() - started.getTime(),
    };
    logger.info('ingest finished', { ...out, snapshot });
    return out;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    logger.error('ingest failed', { source: adapter.id, error: message });
    await store.setSourceState({ ...state, lastAttempt: startedIso, lastError: message });
    return { source: adapter.id, status: 'failed', reason: message };
  }
}
