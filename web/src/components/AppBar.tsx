// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { useEffect, useRef, useState } from 'react';
import type { SourcesResponse } from '@radar/shared';
import { fetchSources } from '../api';
import { VIEW_PATHS, VIEWS, type View } from '../state';
import { setTheme, useTheme } from '../theme';
import { Link } from './common';
import { ExportMenu, type ExportFormat } from './ExportMenu';
import { startTour } from './Tour';
import {
  BellIcon,
  BookmarkIcon,
  HelpIcon,
  CompareIcon,
  LogoIcon,
  MoonIcon,
  QuarterIcon,
  RelationsIcon,
  SearchIcon,
  SunIcon,
  TimelineIcon,
  TopicsIcon,
} from './icons';

const NAV: Record<View, { label: string; icon: () => React.JSX.Element; tip: string }> = {
  quarter: {
    label: 'Quarter',
    icon: QuarterIcon,
    tip: 'What reaches preview, release or retirement in one quarter, month by month.',
  },
  compare: {
    label: 'Compare',
    icon: CompareIcon,
    tip: 'Two quarters side by side: what moved on, slipped or is new.',
  },
  timeline: {
    label: 'Timeline',
    icon: () => <TimelineIcon />,
    tip: 'Each feature as a bar from announcement to release, over several quarters.',
  },
  topics: {
    label: 'Topics',
    icon: () => <TopicsIcon />,
    tip: 'Features grouped by subject, such as Teams Calling or Copilot, across all sources.',
  },
  relations: {
    label: 'Relations',
    icon: () => <RelationsIcon />,
    tip: 'How one feature connects to others: same product, same topic, linked docs.',
  },
  watchlist: {
    label: 'Watchlist',
    icon: BellIcon,
    tip: 'The features you watch, and what changed since you last looked.',
  },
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
    <Link
      className="sync"
      href="/sources"
      data-tip={
        failing
          ? 'Some sources could not be read last time. Open to see which, and what the radar reads.'
          : 'The radar reads public Microsoft sources every 6 hours. Open to see which ones.'
      }
    >
      <span className={`sync-dot${failing ? ' warn' : ''}`} aria-hidden="true" />
      {data === undefined && 'Checking sources…'}
      {data === null && 'Sources'}
      {data && (last ? `Sources synced ${ago(last)}` : 'Sources not synced yet')}
      {failing > 0 && <span className="visually-hidden">, {failing} failing</span>}
    </Link>
  );
}

/** Light or dark. Without a choice, the site follows the device. */
function ThemeButton() {
  const theme = useTheme();
  const light = theme === 'light';
  return (
    <button
      className="ibtn theme-btn"
      type="button"
      aria-pressed={light}
      aria-label="Light mode"
      data-tip={light ? 'Switch to dark mode.' : 'Switch to light mode: dark text on a light background.'}
      onClick={() => setTheme(light ? 'dark' : 'light')}
    >
      {light ? <MoonIcon /> : <SunIcon />}
    </button>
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
  onExport?: (format: ExportFormat) => void;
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
          const { label, icon: Icon, tip } = NAV[v];
          return (
            <Link
              key={v}
              className="navlink"
              href={`${VIEW_PATHS[v]}${filters}`}
              aria-current={view === v ? 'page' : undefined}
              data-tip={tip}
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
          <button
            className="btn"
            type="button"
            onClick={onSave}
            data-tip="Keep these filters under a name, to open them again in one click."
          >
            <BookmarkIcon />
            Save view
          </button>
        )}
        {onExport && <ExportMenu count={exportCount} onExport={onExport} />}
        <ThemeButton />
        <button
          className="ibtn"
          type="button"
          aria-label="Take the tour"
          data-tip="A one-minute tour of the page: the views, the filters, the cards and the details."
          onClick={startTour}
        >
          <HelpIcon />
        </button>
      </div>
    </header>
  );
}
