// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { useEffect, useState } from 'react';
import type { RelationsGraph, TopicsResponse } from '@radar/shared';
import { fetchGraph, fetchTopics } from './api';

/**
 * The meaning data, loaded once per page: the similarity graph (neighbours of every feature) and the
 * topics built from it. Undefined while loading, null when it isn't available.
 */
let graphCache: Promise<RelationsGraph | null> | undefined;
let topicsCache: Promise<TopicsResponse | null> | undefined;

export const loadMeaning = () => (graphCache ??= fetchGraph().catch(() => null));
export const loadTopics = () => (topicsCache ??= fetchTopics().catch(() => null));

function useLoaded<T>(load: () => Promise<T | null>): T | null | undefined {
  const [value, setValue] = useState<T | null>();
  useEffect(() => {
    let live = true;
    void load().then((v) => live && setValue(v));
    return () => {
      live = false;
    };
  }, [load]);
  return value;
}

export const useMeaning = () => useLoaded(loadMeaning);
export const useTopics = () => useLoaded(loadTopics);

/** Neighbours of one feature from the graph: [id, similarity 0–1], best first. */
export function neighboursIn(graph: RelationsGraph, at: Map<string, number>, id: string): [string, number][] {
  const i = at.get(id);
  if (i === undefined) return [];
  const pairs = graph.neighbors[i] ?? [];
  const out: [string, number][] = [];
  for (let p = 0; p < pairs.length; p += 2) out.push([graph.ids[pairs[p]!]!, pairs[p + 1]! / 1000]);
  return out;
}
