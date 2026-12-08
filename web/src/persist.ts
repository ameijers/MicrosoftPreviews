// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { useCallback, useState } from 'react';

/**
 * Remembered settings, kept in this browser's local storage. The URL stays the source of truth for
 * filters and the view (so links can be shared); the last URL state is stored and put back when the
 * page is opened without one. Smaller UI settings (map layout, table sort, expanded families) are
 * stored on their own.
 */
const VIEW_KEY = 'radar.view';

export function readStored<T>(key: string, valid: (v: unknown) => v is T): T | undefined {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return undefined;
    const value: unknown = JSON.parse(raw);
    return valid(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

export function writeStored(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or disabled: the setting just isn't remembered
  }
}

/** useState that starts from, and writes to, local storage. */
export function usePersistentState<T>(
  key: string,
  initial: T,
  valid: (v: unknown) => v is T,
): [T, (next: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => readStored(key, valid) ?? initial);
  const set = useCallback(
    (next: T | ((prev: T) => T)) =>
      setValue((prev) => {
        const v = typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
        writeStored(key, v);
        return v;
      }),
    [key],
  );
  return [value, set];
}

const isString = (v: unknown): v is string => typeof v === 'string';

/** The last view: a query string (Quarter view) or a path with its query string ('' when all defaults). */
export function storedView(): string | undefined {
  return readStored(VIEW_KEY, isString);
}

export function saveView(view: string) {
  writeStored(VIEW_KEY, view.startsWith('/') || view.startsWith('?') || view === '' ? view : `?${view}`);
}

/**
 * Before the app renders: the home page opened without a query string goes back to the last view
 * (its filters, and its path when that was another view). A link with its own query string always wins.
 */
export function restoreView(loc: Location = window.location, history: History = window.history) {
  if (loc.search || loc.pathname !== '/') return;
  const view = storedView();
  if (!view) return;
  // The site always opens in the full view, also for a simple page stored by an earlier version.
  const url = (view.startsWith('/') ? view : `/${view}`).replace(/^\/simple\/?/, '/');
  if (url !== '/') history.replaceState(history.state, '', `${url}${loc.hash}`);
}
