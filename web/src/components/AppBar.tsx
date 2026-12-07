// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { useEffect, useRef, useState } from 'react';
import type { SourcesResponse } from '@radar/shared';
import { fetchSources } from '../api';
import { VIEW_PATHS, VIEWS, type View } from '../state';
import { Link } from './common';
import {
  BellIcon,
  BookmarkIcon,
  CompareIcon,
  ExportIcon,
  LogoIcon,
  QuarterIcon,
  RelationsIcon,
  SearchIcon,
  TimelineIcon,
  TopicsIcon,
} from './icons';

const NAV: Record<View, { label: string; icon: () => React.JSX.Element }> = {
  quarter: { label: 'Quarter', icon: QuarterIcon },
  compare: { label: 'Compare', icon: CompareIcon },
  timeline: { label: 'Timeline', icon: () => <TimelineIcon /> },
  topics: { label: 'Topics', icon: () => <TopicsIcon /> },
  relations: { label: 'Relations', icon: () => <RelationsIcon /> },
  watchlist: { label: 'Watchlist', icon: BellIcon },
};

function ago(iso: string, now = Date.now()): string {
  const mins = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago`;
}

/** "Sources synced 2 h ago", from the latest successful run of any enabled source. */
function SyncStatus() {
  const [data, setData] = useState<SourcesResponse | null>();
  useEffect(() => {
    const ctrl = new AbortController();
    fetchSources(ctrl.signal)
      .then(setData)
      .catch(() => !ctrl.signal.aborted && setData(null));
    return () => ctrl.abort();
  }, []);
  const enabled = data?.sources.filter((s) => s.enabled) ?? [];
  const last = enabled
    .map((s) => s.lastSuccess)
    .filter((d): d is string => Boolean(d))
    .sort()
    .at(-1);
  const failing = enabled.filter((s) => s.lastError).length;
  return (
    <Link className="sync" href="/sources">
      <span className={`sync-dot${failing ? ' warn' : ''}`} aria-hidden="true" />
      {data === undefined && 'Checking sources…'}
      {data === null && 'Sources'}
      {data && (last ? `Sources synced ${ago(last)}` : 'Sources not synced yet')}
      {failing > 0 && <span className="visually-hidden">, {failing} failing</span>}
    </Link>
  );
}

function withoutItem(search: string): string {
  const p = new URLSearchParams(search);
  p.delete('item');
  const out = p.toString().replace(/%3A/g, ':');
  return out ? `?${out}` : '';
}

interface Props {
  view?: View;
  search: string;
  query: string;
  onQuery: (q: string) => void;
  onSave?: () => void;
  onExport?: () => void;
  exportCount: number;
  /** Unread watchlist changes, shown as a badge on the Watchlist link. */
  unread?: number;
}

export function AppBar({ view, search, query, onQuery, onSave, onExport, exportCount, unread = 0 }: Props) {
  const input = useRef<HTMLInputElement>(null);
  // Moving between views keeps the filters, not the selected feature (that would open its drawer).
  const filters = withoutItem(search);
  // "/" focuses the search box, as the design's key hint says.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <header className="appbar">
      <Link className="brand" href={`/${filters}`}>
        <LogoIcon />
        <span style={{ display: 'flex', flexDirection: 'column' }}>
          <span className="brand-name">Preview Radar</span>
          <span className="brand-sub">Microsoft product radar</span>
        </span>
      </Link>
      <nav className="viewnav" aria-label="Views">
        {VIEWS.map((v) => {
          const { label, icon: Icon } = NAV[v];
          return (
            <Link
              key={v}
              className="navlink"
              href={`${VIEW_PATHS[v]}${filters}`}
              aria-current={view === v ? 'page' : undefined}
            >
              <Icon />
              {label}
              {v === 'watchlist' && unread > 0 && (
                <span className="nav-badge">
                  {unread}
                  <span className="visually-hidden"> unread {unread === 1 ? 'change' : 'changes'}</span>
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      <label className="searchbox">
        <SearchIcon />
        <span className="visually-hidden">Search features and products</span>
        <input
          ref={input}
          type="search"
          placeholder="Search products, features, tags…"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
        />
        <kbd aria-hidden="true">/</kbd>
      </label>
      <div className="appbar-actions">
        <SyncStatus />
        {onSave && (
          <button className="btn" type="button" onClick={onSave}>
            <BookmarkIcon />
            Save view
          </button>
        )}
        {onExport && (
          <button
            className="btn"
            type="button"
            onClick={onExport}
            disabled={exportCount === 0}
            aria-label={`Export ${exportCount} features as CSV`}
          >
            <ExportIcon />
            Export
          </button>
        )}
      </div>
    </header>
  );
}
