// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { ItemSummary, ResourceIndex } from '@radar/shared';
import { fetchItems, fetchResourceIndex } from './api';
import { ActiveFilters, chipsOf } from './components/ActiveFilters';
import { AppBar } from './components/AppBar';
import { CompareView } from './components/CompareView';
import { DetailPanel } from './components/DetailPanel';
import { NeighbourhoodView } from './components/NeighbourhoodView';
import { TopicsView } from './components/TopicsView';
import { FilterRail } from './components/FilterRail';
import { QuarterView } from './components/QuarterView';
import { RelationsView } from './components/RelationsView';
import { SourcesPage } from './components/SourcesPage';
import { TimelineView } from './components/TimelineView';
import { TooltipLayer } from './components/Tooltip';
import { Tour } from './components/Tour';
import { WatchlistView } from './components/WatchlistView';
import { countFacets, relatedCount } from './counts';
import { downloadCsv } from './csv';
import type { ExportFormat } from './components/ExportMenu';
import { PrintReport } from './components/PrintReport';
import { buildReport, download, toMarkdown } from './report';
import { simpleReport, simpleSections } from './simple';
import { SimpleView } from './components/SimpleView';
import { saveView, storedView } from './persist';
import { milestonePasses, quarterMilestones, quarterOf } from './quarter';
import { navigate, useLocation } from './router';
import {
  addSavedView,
  filtersOf,
  loadSavedViews,
  PRESETS,
  removeSavedView,
  type Filters,
} from './savedViews';
import {
  DATA_FROM,
  DATA_TO,
  itemPasses,
  parseState,
  serializeState,
  viewOf,
  type View,
  type ViewState,
} from './state';
import { panelStyle, panelsShown, setPanelOpen, usePanelWidths } from './panels';
import { useWatch } from './watch';
import { useWatchData } from './watchData';

type Load =
  { status: 'loading' } | { status: 'error'; message: string } | { status: 'ok'; items: ItemSummary[] };

const todayIso = () => new Date().toISOString().slice(0, 10);

export function App() {
  const { path, search } = useLocation();
  const state = useMemo(() => parseState(search), [search]);
  const view: View | undefined = viewOf(path);
  const onSources = path === '/sources' || path === '/sources/';
  const onSimple = path === '/simple' || path === '/simple/';
  const today = todayIso();

  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [index, setIndex] = useState<ResourceIndex>();
  const [query, setQuery] = useState(state.q);
  const [saved, setSaved] = useState(loadSavedViews);
  const [saving, setSaving] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  const update = useCallback((patch: Partial<ViewState>, opts: { replace?: boolean } = {}) => {
    navigate(window.location.pathname + serializeState({ ...stateRef.current, ...patch }), opts);
  }, []);

  // Debounced search box → URL. A URL change (back, a saved view) updates the box.
  useEffect(() => setQuery(state.q), [state.q]);
  useEffect(() => {
    if (query === stateRef.current.q) return;
    const t = setTimeout(() => update({ q: query }, { replace: true }), 250);
    return () => clearTimeout(t);
  }, [query, update]);

  useEffect(() => {
    const ctrl = new AbortController();
    fetchItems(DATA_FROM, DATA_TO, ctrl.signal)
      .then((r) => setLoad({ status: 'ok', items: r.items }))
      .catch((e: unknown) => {
        if (!ctrl.signal.aborted)
          setLoad({ status: 'error', message: e instanceof Error ? e.message : String(e) });
      });
    fetchResourceIndex(ctrl.signal)
      .then(setIndex)
      .catch(() => undefined);
    return () => ctrl.abort();
  }, []);

  // Remember the last view (filters and path) for the next visit.
  useEffect(() => {
    if (view) saveView(path === '/' ? search : `${path}${search}`);
    // The simple page is remembered the same way, so the site reopens the interface used last.
    else if (onSimple) saveView(`/simple${search}`);
  }, [view, onSimple, path, search]);

  const all = useMemo(() => (load.status === 'ok' ? load.items : []), [load]);
  const byId = useMemo(() => new Map(all.map((i) => [i.id, i])), [all]);

  // Quarter view: milestones. Other views: items.
  const quarter = useMemo(() => quarterOf(state.quarter), [state.quarter]);
  const milestones = useMemo(() => quarterMilestones(all, quarter, today), [all, quarter, today]);
  const visibleMs = useMemo(() => milestones.filter((m) => milestonePasses(m, state)), [milestones, state]);

  // Compare view: the milestones of two quarters.
  const qa = useMemo(() => quarterOf(state.qa), [state.qa]);
  const qb = useMemo(() => quarterOf(state.qb), [state.qb]);
  const msA = useMemo(
    () => (view === 'compare' ? quarterMilestones(all, qa, today) : []),
    [view, all, qa, today],
  );
  const msB = useMemo(
    () => (view === 'compare' ? quarterMilestones(all, qb, today) : []),
    [view, all, qb, today],
  );
  const visA = useMemo(() => msA.filter((m) => milestonePasses(m, state)), [msA, state]);
  const visB = useMemo(() => msB.filter((m) => milestonePasses(m, state)), [msB, state]);
  const filtered = useMemo(() => all.filter((i) => itemPasses(i, state)), [all, state]);

  const visibleItems = useMemo(() => {
    if (view !== 'quarter' && view !== 'compare') return filtered;
    const seen = new Map<string, ItemSummary>();
    for (const m of view === 'quarter' ? visibleMs : [...visA, ...visB]) seen.set(m.item.id, m.item);
    return [...seen.values()];
  }, [view, filtered, visibleMs, visA, visB]);

  const counts = useMemo(
    () =>
      view === 'quarter' || view === 'compare'
        ? countFacets(
            (view === 'quarter' ? milestones : [...msA, ...msB]).map((m) => ({
              item: m.item,
              stage: m.stage,
              passes: (skip) => milestonePasses(m, state, skip),
            })),
            visibleItems,
            index,
            state,
            all,
          )
        : countFacets(
            all.map((i) => ({ item: i, stage: i.stage, passes: (skip) => itemPasses(i, state, skip) })),
            visibleItems,
            index,
            state,
            all,
          ),
    [view, milestones, msA, msB, all, visibleItems, index, state],
  );

  // The watchlist: its unread count shows in the nav on every view.
  const widths = usePanelWidths();
  const watch = useWatch();
  const watchData = useWatchData(watch.ids, watch.read, byId, state, today);

  // Exports: CSV, Markdown, and a print layout for PDF. Ctrl+P prints the same report.
  // The simple view: three plain lists of the features that pass the filters.
  const sections = useMemo(
    () => (onSimple && load.status === 'ok' ? simpleSections(filtered, today) : undefined),
    [onSimple, load.status, filtered, today],
  );
  const simpleExport = useCallback(() => {
    const filters = chipsOf(state)
      .map((c) => `${c.group}: ${c.text}`)
      .join('; ');
    return simpleReport(sections ?? [], { filters: filters || 'None', link: window.location.href });
  }, [sections, state]);

  const report = useCallback(() => {
    if (onSimple) return simpleExport().report;
    const scope =
      view === 'quarter'
        ? `Quarter view, ${quarter.label}`
        : view === 'compare'
          ? `Compare, ${qa.label} and ${qb.label}`
          : 'all features that match the filters';
    const filters = chipsOf(state)
      .map((c) => `${c.group}: ${c.text}`)
      .join('; ');
    return buildReport(visibleItems, { scope, filters: filters || 'None', link: window.location.href });
  }, [onSimple, simpleExport, view, quarter, qa, qb, state, visibleItems]);
  const [printing, setPrinting] = useState<ReturnType<typeof report>>();
  const reportRef = useRef(report);
  reportRef.current = report;
  useEffect(() => {
    const before = () => flushSync(() => setPrinting(reportRef.current()));
    const after = () => setPrinting(undefined);
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);
  const exportAs = (format: ExportFormat) => {
    const stamp = todayIso();
    if (format === 'csv')
      downloadCsv(onSimple ? simpleExport().items : visibleItems, `preview-radar-${stamp}.csv`);
    else if (format === 'md')
      download(toMarkdown(report()), `preview-radar-${stamp}.md`, 'text/markdown;charset=utf-8');
    else window.print();
  };

  const selected = (state.item && byId.get(state.item)) || visibleMs[0]?.item;
  // Timeline, Topics and Relations have no first milestone to fall back on: only what was picked.
  const timelineItem = state.item ? byId.get(state.item) : undefined;
  const select = useCallback(
    (id: string) => {
      update({ item: id }, { replace: true });
      // On narrow screens the details are a drawer: open it on the feature just picked.
      if (panelsShown().narrow) setPanelOpen('detail', true);
    },
    [update],
  );
  const pickView = useCallback((f: Filters) => update({ ...f }), [update]);

  const rail = (top?: ReactNode) => (
    <FilterRail
      state={state}
      counts={counts}
      onChange={(patch) => update(patch)}
      views={[...PRESETS, ...saved]}
      onPickView={pickView}
      onRemoveView={(id) => setSaved((v) => removeSavedView(v, id))}
      saving={saving}
      onSave={(label) => {
        setSaved((v) => addSavedView(v, label, filtersOf(state)));
        setSaving(false);
      }}
      onCancelSave={() => setSaving(false)}
      {...(view === 'quarter' || view === 'compare' ? { hideStages: ['planned' as const] } : {})}
      {...(view === 'compare' ? { note: 'Counts cover both quarters.' } : {})}
      {...(top ? { top } : {})}
    />
  );

  if (onSimple)
    return (
      <>
        <SimpleView
          sections={sections}
          allItems={all}
          state={state}
          search={search}
          query={query}
          onQuery={setQuery}
          onChange={(patch) => update(patch)}
          onExport={exportAs}
          exportCount={sections ? simpleExport().items.length : 0}
          {...(load.status === 'error' ? { error: load.message } : {})}
        />
        <TooltipLayer />
        {printing && <PrintReport report={printing} />}
      </>
    );

  if (onSources)
    return (
      <div className="app">
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <AppBar search={storedView() ?? ''} query={query} onQuery={setQuery} exportCount={0} />
        <div className="legacy" id="main">
          <SourcesPage />
        </div>
        <TooltipLayer />
      </div>
    );

  return (
    <div className="app app-fit">
      <a href="#main" className="skip-link">
        Skip to results
      </a>
      <AppBar
        {...(view ? { view } : {})}
        search={search}
        query={query}
        onQuery={setQuery}
        onSave={() => setSaving(true)}
        onExport={exportAs}
        exportCount={visibleItems.length}
        unread={watchData.unread}
      />
      <div className="shell" style={panelStyle(widths)}>
        {view === 'watchlist' && load.status === 'ok' ? (
          <WatchlistView
            all={all}
            watch={watch}
            data={watchData}
            state={state}
            today={today}
            onChange={update}
          />
        ) : view === 'relations' && state.map === '3d' && load.status === 'ok' ? (
          <RelationsView
            items={filtered}
            state={state}
            {...(index ? { index } : {})}
            today={today}
            onChange={update}
            renderRail={rail}
          />
        ) : (
          <>
            {rail()}
            <main className="content" id="main" tabIndex={-1}>
              {(view === 'watchlist' || view === 'relations') && load.status !== 'ok' && (
                <ActiveFilters state={state} onChange={(patch) => update(patch)} />
              )}
              {load.status === 'loading' && (
                <p className="muted" aria-live="polite">
                  Loading features…
                </p>
              )}
              {load.status === 'error' && (
                <p role="alert">Could not load features ({load.message}). Is the API running?</p>
              )}
              {load.status === 'ok' && view === 'quarter' && (
                <QuarterView
                  quarter={quarter}
                  visible={visibleMs}
                  hidden={milestones.length - visibleMs.length}
                  lanes={state.lanes}
                  {...(selected ? { selected: selected.id } : {})}
                  today={today}
                  onChange={(patch) => update(patch)}
                  onSelect={select}
                  filters={<ActiveFilters state={state} onChange={(patch) => update(patch)} />}
                />
              )}
              {load.status === 'ok' && view === 'timeline' && (
                <TimelineView
                  items={filtered}
                  state={state}
                  today={today}
                  {...(state.item ? { selected: state.item } : {})}
                  relatedCount={(id) => relatedCount(id, index, state)}
                  onChange={update}
                  onSelect={select}
                  filters={<ActiveFilters state={state} onChange={(patch) => update(patch)} />}
                />
              )}
              {load.status === 'ok' && view === 'topics' && (
                <TopicsView
                  items={filtered}
                  state={state}
                  today={today}
                  onSelect={select}
                  filters={<ActiveFilters state={state} onChange={(patch) => update(patch)} />}
                />
              )}
              {load.status === 'ok' && view === 'relations' && (
                <NeighbourhoodView
                  items={filtered}
                  all={byId}
                  state={state}
                  today={today}
                  onSelect={(id) => update({ item: id }, { replace: true })}
                  onChange={(patch) => update(patch)}
                  filters={<ActiveFilters state={state} onChange={(patch) => update(patch)} />}
                />
              )}
              {load.status === 'ok' && view === 'compare' && (
                <CompareView
                  qa={qa}
                  qb={qb}
                  a={visA}
                  b={visB}
                  state={state}
                  onChange={(patch) => update(patch)}
                  filters={<ActiveFilters state={state} onChange={(patch) => update(patch)} />}
                />
              )}
              {!view && (
                <div className="placeholder">
                  <h1 className="display" style={{ fontSize: 22, marginBottom: 8 }}>
                    Page not found
                  </h1>
                  <a href="/">Go to the Quarter view</a>
                </div>
              )}
            </main>
            {view === 'quarter' && load.status === 'ok' && (
              <DetailPanel
                byId={byId}
                {...(selected ? { item: selected } : {})}
                state={state}
                search={search}
                today={today}
                onChange={(patch) => update(patch)}
                onSelect={select}
              />
            )}
            {(view === 'timeline' || view === 'topics' || view === 'relations') && load.status === 'ok' && (
              <DetailPanel
                byId={byId}
                {...(timelineItem ? { item: timelineItem } : {})}
                state={state}
                search={search}
                today={today}
                onChange={(patch) => update(patch)}
                onSelect={select}
                onTimeline={view === 'timeline'}
                pickWhat="a feature"
              />
            )}
          </>
        )}
      </div>
      <footer className="app-footer">
        <p>
          Data from public Microsoft sources, refreshed every 6 hours. Dates are as precise as the source
          gives them. Not affiliated with Microsoft.
        </p>
      </footer>
      <TooltipLayer />
      {load.status === 'ok' && <Tour />}
      {printing && <PrintReport report={printing} />}
    </div>
  );
}
