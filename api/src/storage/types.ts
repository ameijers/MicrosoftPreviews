// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import type { ChangeEvent, ItemSummary, PreviewItem, SourceId, SourceState } from '@radar/shared';

export interface ChangeQuery {
  /** ISO instant; only changes at or after it. */
  since?: string;
  limit?: number;
  /** Leave out "added" events (the first load of a source floods them). */
  types?: ChangeEvent['type'][];
}

/**
 * Persistence for items, change events and per-source ingestion state.
 * Two implementations: MemoryStore (local dev, tests, optional JSON file) and CosmosStore.
 */
export interface ItemStore {
  readonly kind: 'memory' | 'cosmos';
  /** Prepares the store (creates containers where the store is allowed to). */
  init(): Promise<void>;
  /** Every item of one source, with history; used by ingestion to diff. */
  loadSource(source: SourceId): Promise<PreviewItem[]>;
  /** Compact summaries of all current (not removed) items; used by the HTTP API. */
  loadSummaries(): Promise<ItemSummary[]>;
  getItem(id: string): Promise<PreviewItem | undefined>;
  /**
   * Writes items. `previousFamily` maps item id to its old family when it changed: the family is the
   * partition key, so the old document must be deleted.
   */
  saveItems(items: PreviewItem[], previousFamily?: Map<string, string>): Promise<void>;
  addChanges(changes: ChangeEvent[]): Promise<void>;
  listChanges(query: ChangeQuery): Promise<ChangeEvent[]>;
  getSourceState(source: SourceId): Promise<SourceState | undefined>;
  listSourceStates(): Promise<SourceState[]>;
  setSourceState(state: SourceState): Promise<void>;
  /** A value that changes whenever items are written (lets API instances refresh their cache). */
  getVersion(): Promise<string>;
  /** Persists buffered writes (memory store with a file); no-op otherwise. */
  flush(): Promise<void>;
}

/** Raw source payloads, kept for auditing and re-mapping without refetching. */
export interface SnapshotStore {
  save(source: SourceId, fetchedAt: string, raw: unknown, full: boolean): Promise<string>;
}
