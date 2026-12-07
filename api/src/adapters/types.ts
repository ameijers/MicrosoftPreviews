// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import type { AccessInfo, MappedItem, SourceId } from '@radar/shared';
import type { HttpClient } from '../http/httpClient.js';

export interface Logger {
  info(message: string, props?: Record<string, unknown>): void;
  warn(message: string, props?: Record<string, unknown>): void;
  error(message: string, props?: Record<string, unknown>): void;
}

export const consoleLogger: Logger = {
  info: (m, p) => console.log(m, p ?? ''),
  warn: (m, p) => console.warn(m, p ?? ''),
  error: (m, p) => console.error(m, p ?? ''),
};

export interface FetchContext {
  http: HttpClient;
  logger: Logger;
  /** When set, fetch only items modified after this instant (incremental run). */
  since?: Date;
  /** Upper bound on pages/requests, as a safety net. */
  maxPages?: number;
  /** The marker the adapter returned last time (e.g. page updated_at values), to skip unchanged pages. */
  marker?: Record<string, string>;
}

export interface FetchResult<Raw> {
  raw: Raw;
  fetchedAt: string;
  /** True for a full snapshot; false for an incremental (since) fetch. */
  full: boolean;
  /** Number of HTTP requests made (for telemetry). */
  requests: number;
  /** Saved in the source state and passed back as ctx.marker next time. */
  marker?: Record<string, string>;
}

export interface MapContext {
  /** "Now" used for date-relative stage decisions; injectable for tests. */
  now: Date;
  logger?: Logger;
}

/**
 * One data source. `fetch` talks to the network; `map` is a pure function from the raw payload to
 * normalised items, so it can be unit-tested against the saved samples in docs/source-samples.
 */
export interface SourceAdapter<Raw = unknown> {
  readonly id: SourceId;
  readonly label: string;
  /** True when fetch honours ctx.since (otherwise every run is a full fetch). */
  readonly incremental?: boolean;
  fetch(ctx: FetchContext): Promise<FetchResult<Raw>>;
  map(raw: Raw, ctx: MapContext): MappedItem[];
}

/** A fresh copy of the "unknown" access info (enrichment fills this in later). */
export const unknownAccess = (): AccessInfo => ({
  method: 'unknown',
  steps: [],
  links: [],
  confidence: 'unknown',
});
