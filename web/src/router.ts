// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { useSyncExternalStore } from 'react';

/**
 * A minimal history-API router: the app only has "/" and "/item/{id}", so a library is not needed.
 * The query string carries the filter state and survives navigation between the two.
 */
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

window.addEventListener('popstate', notify);

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

const snapshot = () => window.location.pathname + window.location.search;

export function useLocation(): { path: string; search: string } {
  const href = useSyncExternalStore(subscribe, snapshot);
  const i = href.indexOf('?');
  return i === -1 ? { path: href, search: '' } : { path: href.slice(0, i), search: href.slice(i) };
}

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  if (to === snapshot()) return;
  if (opts.replace) window.history.replaceState(null, '', to);
  else window.history.pushState(null, '', to);
  notify();
}

export function matchItemRoute(path: string): string | undefined {
  const m = /^\/item\/([0-9a-f]{16})\/?$/.exec(path);
  return m?.[1];
}
