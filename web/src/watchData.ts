// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { useEffect, useMemo, useState } from 'react';
import type { ItemSummary, PreviewItem, ResourceLink } from '@radar/shared';
import { fetchItem, fetchResources } from './api';
import { visibleLinks } from './components/DetailPanel';
import type { ViewState } from './state';
import { cardOf, feedOf, isUnread, type FeedEntry, type WatchCard } from './watch';

/** What was loaded for one watched feature: its history and its related links. */
interface Loaded {
  history: PreviewItem['history'];
  links: ResourceLink[];
}

// Per page load: a watched feature is fetched once, however often the view is opened.
const cache = new Map<string, Promise<Loaded>>();

function load(id: string): Promise<Loaded> {
  let p = cache.get(id);
  if (!p) {
    p = Promise.all([
      fetchItem(id).then(
        (i) => i.history,
        () => [],
      ),
      fetchResources(id).then(
        (r) => r.links,
        () => [],
      ),
    ]).then(([history, links]) => ({ history, links }));
    cache.set(id, p);
  }
  return p;
}

export interface WatchData {
  cards: WatchCard[];
  feed: FeedEntry[];
  unread: number;
  /** Still loading some watched features' history. */
  loading: boolean;
}

/**
 * The watchlist's cards and change feed. Used by the app bar (the unread badge) and the view.
 * Ids no longer in the data (a feature the source removed) are skipped.
 */
export function useWatchData(
  ids: string[],
  read: string[],
  byId: Map<string, ItemSummary>,
  state: Pick<ViewState, 'rel' | 'ms' | 'hide'>,
  today: string,
): WatchData {
  const [loaded, setLoaded] = useState<Map<string, Loaded>>(new Map());
  const key = ids.join(',');

  useEffect(() => {
    let live = true;
    for (const id of key ? key.split(',') : [])
      void load(id).then((l) => {
        if (live) setLoaded((m) => (m.get(id) === l ? m : new Map(m).set(id, l)));
      });
    return () => {
      live = false;
    };
  }, [key]);

  const { rel, ms, hide } = state;
  return useMemo(() => {
    const items = ids.map((id) => byId.get(id)).filter((i): i is ItemSummary => i !== undefined);
    const filters = { rel, ms, hide };
    const cards = items.map((i) => cardOf(i, today, loaded.get(i.id)?.history));
    const feed = items
      .flatMap((i) => {
        const l = loaded.get(i.id);
        return feedOf(i, today, l?.history, l ? visibleLinks(l.links, filters) : []);
      })
      .sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id));
    const done = new Set(read);
    return {
      cards,
      feed,
      unread: feed.filter((e) => isUnread(e, done, today)).length,
      loading: items.some((i) => !loaded.has(i.id)),
    };
  }, [ids, read, byId, rel, ms, hide, today, loaded]);
}
