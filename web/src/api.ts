// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import type {
  ChangeEvent,
  ItemSummary,
  PreviewItem,
  RelatedItem,
  RelationsGraph,
  ResourceIndex,
  ResourcesResponse,
  SourcesResponse,
  TopicsResponse,
} from '@radar/shared';

export interface ItemsResponse {
  total: number;
  truncated: boolean;
  items: ItemSummary[];
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { headers: { Accept: 'application/json' }, ...(signal ? { signal } : {}) });
  if (!res.ok) throw new ApiError(res.status, `${res.status} ${res.statusText}`);
  return (await res.json()) as T;
}

export const fetchItems = (from: string, to: string, signal?: AbortSignal) =>
  getJson<ItemsResponse>(`/api/items?from=${from}&to=${to}&limit=20000`, signal);

export const fetchItem = (id: string, signal?: AbortSignal) =>
  getJson<PreviewItem>(`/api/items/${encodeURIComponent(id)}`, signal);

export const fetchChanges = (days: number, signal?: AbortSignal) =>
  getJson<{ since: string; changes: ChangeEvent[] }>(
    `/api/changes?days=${days}&types=new-product,added,stage,date,restored&limit=300`,
    signal,
  );

export const fetchSources = (signal?: AbortSignal) => getJson<SourcesResponse>('/api/sources', signal);

export const fetchGraph = (signal?: AbortSignal) => getJson<RelationsGraph>('/api/graph', signal);

export const fetchTopics = (signal?: AbortSignal) => getJson<TopicsResponse>('/api/topics', signal);

export const fetchRelated = (id: string, signal?: AbortSignal) =>
  getJson<{ available: boolean; generatedAt?: string; items: RelatedItem[] }>(
    `/api/items/${encodeURIComponent(id)}/related`,
    signal,
  );

export const fetchResources = (id: string, signal?: AbortSignal) =>
  getJson<ResourcesResponse>(`/api/items/${encodeURIComponent(id)}/resources`, signal);

export const fetchResourceIndex = (signal?: AbortSignal) => getJson<ResourceIndex>('/api/resources', signal);
