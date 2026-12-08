// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import {
  quarterStart,
  type ItemSummary,
  type RelationsGraph,
  type ResourceIndex,
  type ResourcesResponse,
} from '@radar/shared';
import { fetchResources } from '../api';
import { loadMeaning } from '../meaning';
import { domainOf, LIFECYCLE_LABEL, relTypeOf, type RelType } from '../facets';
import { lifecycleOf } from '../quarter';
import { usePersistentState } from '../persist';
import {
  buildGraph,
  familyId,
  hopsFrom,
  whyLinked,
  ALL_FEATURES,
  MAX_FEATURES,
  type RGraph,
  type RNode,
} from '../relations';
import { serializeState, type ViewState } from '../state';
import { monthDate } from '../timeline';
import { Link } from './common';
import { visibleLinks } from './DetailPanel';
import { ChevronLeft, ChevronRight, ExternalIcon, SearchIcon } from './icons';
import { SidePanel } from './SidePanel';
import { WatchButton } from './WatchButton';
import { createRelationsScene, DRAG, type RelationsScene } from './relationsScene';

const CONTENT_KIND: Record<RelType, string> = {
  docs: 'Documentation',
  blog: 'Blog post',
  code: 'Code sample',
  community: 'Community answer',
};
/** How many features the map draws (the issue asks for smooth at about 1,000; fewer reads better). */
const DENSITY = [150, 400, MAX_FEATURES, ALL_FEATURES];
const SPACING_DEFAULT = 1.6;
const isDensity = (v: unknown): v is number => typeof v === 'number' && DENSITY.includes(v);
const isSpacing = (v: unknown): v is number => typeof v === 'number' && v >= 1 && v <= 3;

const HOPS = [
  { v: 1, label: '1 hop' },
  { v: 2, label: '2 hops' },
  { v: 99, label: 'Everything' },
];
const TRAIL_MAX = 6;
const LABEL_MAX = 36;
const LIST_CAP = 20;

const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;
const short = (s: string, n = 38) => (s.length > n ? `${s.slice(0, n - 2)}…` : s);

function glyphOf(n: RNode): string {
  if (n.kind === 'feature') return `g g-${n.item!.stage}`;
  if (n.kind === 'family') return 'g g-family';
  return `g g-content${n.link?.origin === 'microsoft' ? '' : ' g-community'}`;
}

/** Why a similar feature is linked to the focus: what they share, in words a reader can check. */
function whyOf(focus: RNode | undefined, n: RNode): string {
  if (!focus?.item || !n.item) return '';
  const { products, words } = whyLinked(focus.item, n.item);
  const parts = [
    ...(products.length ? [`same product: ${products.join(', ')}`] : []),
    ...(words.length ? [`both mention ${words.map((w) => `“${w}”`).join(', ')}`] : []),
  ];
  return parts.length ? parts.join(' · ') : 'reads alike, without sharing words';
}

function subOf(n: RNode, score?: number): string {
  if (n.kind === 'family') return 'Product family';
  if (n.kind === 'content') return `${CONTENT_KIND[relTypeOf(n.link!.kind)]} · ${domainOf(n.link!.url)}`;
  const s = `${LIFECYCLE_LABEL[n.item!.stage] ?? n.item!.stage} · ${n.family}`;
  return score ? `${s} · ${Math.round(score * 100)}% similar` : s;
}

const Icon = ({ d, size = 14 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
    <path
      d={d}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

interface Props {
  /** Features that pass the filters. */
  items: ItemSummary[];
  state: ViewState;
  index?: ResourceIndex;
  today: string;
  onChange: (patch: Partial<ViewState>, opts?: { replace?: boolean }) => void;
  /** The filter rail, with this view's fly-to and neighbourhood controls on top. */
  renderRail: (top: ReactNode) => ReactNode;
}

export function RelationsView({ items, state, index, today, onChange, renderRail }: Props) {
  const [meaning, setMeaning] = useState<RelationsGraph | null>();
  useEffect(() => {
    let live = true;
    void loadMeaning().then((g) => live && setMeaning(g));
    return () => {
      live = false;
    };
  }, []);

  const [focus, setFocus] = useState<string | null>(state.item ?? null);
  const [anchor, setAnchor] = useState<string | undefined>(state.item);
  const [trail, setTrail] = useState<{ id: string; label: string }[]>([]);
  const [hops, setHops] = useState(2);
  // Layout, kept in this browser: how many features are drawn, and how far apart.
  const [density, setDensity] = usePersistentState<number>('radar.relations.density', 400, isDensity);
  const [spacing, setSpacing] = usePersistentState<number>(
    'radar.relations.spacing',
    SPACING_DEFAULT,
    isSpacing,
  );
  const [legendOpen, setLegendOpen] = usePersistentState<boolean>(
    'radar.relations.legend',
    false,
    (v): v is boolean => typeof v === 'boolean',
  );
  // The slider (and the saved value) move at once; the map is rebuilt when it settles, not on every
  // step of a drag.
  const [builtSpacing, setBuiltSpacing] = useState(spacing);
  useEffect(() => {
    if (builtSpacing === spacing) return;
    const t = setTimeout(() => setBuiltSpacing(spacing), 150);
    return () => clearTimeout(t);
  }, [spacing, builtSpacing]);
  // Slow rotation: on by default (off when the system asks for reduced motion); the choice is kept.
  const [auto, setAuto] = usePersistentState<boolean>(
    'radar.relations.autoRotate',
    !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    (v): v is boolean => typeof v === 'boolean',
  );
  const [hover, setHover] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);

  // The anchor feature's related links become content nodes.
  const [res, setRes] = useState<{ id: string; data: ResourcesResponse | null }>();
  useEffect(() => {
    if (!anchor) return;
    const ctrl = new AbortController();
    fetchResources(anchor, ctrl.signal)
      .then((data) => setRes({ id: anchor, data }))
      .catch(() => !ctrl.signal.aborted && setRes({ id: anchor, data: null }));
    return () => ctrl.abort();
  }, [anchor]);
  const links = useMemo(
    () => (res && res.id === anchor && res.data?.links ? visibleLinks(res.data.links, state) : []),
    [res, anchor, state],
  );

  const graph: RGraph = useMemo(
    () =>
      buildGraph({
        items,
        ...(meaning ? { graph: meaning } : {}),
        ...(index ? { index } : {}),
        today,
        max: density,
        spacing: builtSpacing,
        ...(anchor ? { focus: anchor, content: { feature: anchor, links } } : {}),
      }),
    [items, meaning, index, today, anchor, links, density, builtSpacing],
  );
  const focusIdx = focus !== null ? (graph.index.get(focus) ?? null) : null;
  const focusNode = focusIdx !== null ? graph.nodes[focusIdx]! : undefined;
  const hop = useMemo(
    () =>
      focusIdx !== null && hops < 99
        ? hopsFrom(graph.adj, focusIdx, hops, (i) => graph.nodes[i]!.kind === 'family')
        : null,
    [graph, focusIdx, hops],
  );

  const travel = useCallback(
    (id: string | null) => {
      setShowAll(false);
      if (id === null) {
        setFocus(null);
        setTrail([]);
        onChange({ item: undefined }, { replace: true });
        return;
      }
      const n = graph.nodes[graph.index.get(id) ?? -1];
      const item = n?.item ?? items.find((i) => i.id === id);
      const label = n?.label ?? item?.title ?? id;
      setTrail((t) => {
        const at = t.findIndex((x) => x.id === id);
        return (at >= 0 ? t.slice(0, at + 1) : [...t, { id, label }]).slice(-TRAIL_MAX);
      });
      setFocus(id);
      if (n?.kind === 'family') {
        setAnchor(undefined);
        onChange({ item: undefined }, { replace: true });
      } else if (n?.kind !== 'content' && item) {
        setAnchor(id);
        onChange({ item: id }, { replace: true });
      }
    },
    [graph, items, onChange],
  );

  // A feature chosen elsewhere (a link from another view, back and forward).
  useEffect(() => {
    if (state.item && state.item !== focus && state.item !== anchor) travel(state.item);
    // Only the URL drives this (travel and focus are read, not watched).
  }, [state.item]);

  // ---- the WebGL scene
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<RelationsScene>(undefined);
  const labelEls = useRef(new Map<number, HTMLSpanElement>());
  const labelIdx = useRef<number[]>([]);
  const hoverRef = useRef<number | null>(null);
  const overlays = useRef<ResizeObserver | undefined>(undefined);
  const [webgl, setWebgl] = useState(true);

  useEffect(() => {
    if (!host.current) return;
    try {
      const s = createRelationsScene(host.current);
      scene.current = s;
      // For the end-to-end tests: where the drawn map sits in the canvas.
      (host.current as HTMLElement & { mapFrame?: () => unknown }).mapFrame = () => s.frame();
      // Frame the overview between the overlays: measure what they cover whenever any of them resizes.
      const el = host.current;
      const measure = () => {
        const box = el.getBoundingClientRect();
        const top = [...el.querySelectorAll<HTMLElement>('.rel-path, .rel-help')]
          .filter((o) => o.offsetParent !== null)
          .reduce((m, o) => Math.max(m, o.getBoundingClientRect().bottom - box.top), 0);
        const bottom = [...el.querySelectorAll<HTMLElement>('.rel-controls, .rel-legend')]
          .filter((o) => o.offsetParent !== null)
          .reduce((m, o) => Math.max(m, box.bottom - o.getBoundingClientRect().top), 0);
        s.setInsets(top, bottom);
      };
      const watch = new ResizeObserver(measure);
      watch.observe(el);
      el.querySelectorAll('.rel-path, .rel-help, .rel-controls, .rel-legend').forEach((o) =>
        watch.observe(o),
      );
      overlays.current = watch;
      // Labels are placed in priority order (what's hovered, the focus, families, neighbours); one that
      // would overlap a label already placed is hidden, so names never pile up. Hover reads any of them.
      const sizes = new WeakMap<HTMLElement, { w: number; h: number }>();
      s.onFrame(() => {
        const placed: { x0: number; y0: number; x1: number; y1: number }[] = [];
        const order = hoverRef.current !== null ? [hoverRef.current, ...labelIdx.current] : labelIdx.current;
        const done = new Set<number>();
        for (const i of order) {
          if (done.has(i)) continue;
          done.add(i);
          const el = labelEls.current.get(i);
          if (!el) continue;
          const p = s.project(i);
          let size = sizes.get(el);
          if (!size || size.w === 0) {
            size = { w: el.offsetWidth, h: el.offsetHeight };
            sizes.set(el, size);
          }
          const y = p.y + p.r + 6;
          const box = { x0: p.x - size.w / 2, y0: y, x1: p.x + size.w / 2, y1: y + size.h };
          const clash = placed.some((b) => box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0);
          const show = p.visible && !clash;
          el.style.visibility = show ? '' : 'hidden';
          if (!show) continue;
          placed.push(box);
          el.style.transform = `translate(${p.x.toFixed(1)}px, ${y.toFixed(1)}px) translateX(-50%)`;
        }
      });
    } catch {
      setWebgl(false);
    }
    return () => {
      overlays.current?.disconnect();
      scene.current?.dispose();
      scene.current = undefined;
    };
  }, []);

  useEffect(() => scene.current?.setGraph(graph), [graph]);
  useEffect(() => scene.current?.setStyle({ focus: focusIdx, hop }), [graph, focusIdx, hop]);
  useEffect(() => scene.current?.setHover(hover), [graph, hover]);
  useEffect(() => scene.current?.setAuto(auto), [auto]);
  const flown = useRef<string | undefined>(undefined);
  const focusAt = focusNode ? `${focus}@${focusNode.pos.join(',')}` : focus === null ? 'overview' : undefined;
  useEffect(() => {
    // Fly when the focus (or where it sits) changes, not on every rebuild of the graph around it.
    if (focusAt === undefined || flown.current === focusAt) return;
    flown.current = focusAt;
    scene.current?.flyTo(focusIdx);
  }, [focusAt, focusIdx]);

  // Labels: the focus, what's hovered, the families and the focus's direct neighbours.
  const labels = useMemo(() => {
    const out = new Set<number>();
    if (focusIdx !== null) out.add(focusIdx);
    if (hover !== null) out.add(hover);
    graph.nodes.forEach((n, i) => {
      if (n.kind === 'family' && (!hop || hop.has(i))) out.add(i);
    });
    // A family has hundreds of features: naming them all would bury the map. The side panel lists
    // them, and hovering names one.
    if (focusIdx !== null && graph.nodes[focusIdx]!.kind !== 'family')
      for (const { to } of graph.adj[focusIdx]!) {
        if (out.size >= LABEL_MAX) break;
        out.add(to);
      }
    return [...out];
  }, [graph, focusIdx, hover, hop]);
  labelIdx.current = labels;
  // New labels are placed on the next frame.
  useEffect(() => scene.current?.redraw(), [labels]);
  hoverRef.current = hover;

  // Pointer: drag to orbit, click to travel, hover to label; the wheel zooms.
  const drag = useRef<{ x: number; y: number; moved: number } | null>(null);
  const local = (e: { clientX: number; clientY: number }) => {
    const r = host.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      scene.current?.zoom(Math.exp(e.deltaY * 0.002));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const onKey = (e: KeyboardEvent) => {
    const s = scene.current;
    if (!s) return;
    const act: Record<string, () => void> = {
      ArrowLeft: () => s.orbit(-0.25),
      ArrowRight: () => s.orbit(0.25),
      ArrowUp: () => s.tilt(0.18),
      ArrowDown: () => s.tilt(-0.18),
      '+': () => s.zoom(0.65),
      '=': () => s.zoom(0.65),
      '-': () => s.zoom(1.55),
      Home: () => travel(null),
    };
    const f = act[e.key];
    if (f) {
      e.preventDefault();
      f();
    }
  };

  // ---- side panels
  const term = query.trim().toLowerCase();
  const results = useMemo(() => {
    if (!term) return [];
    const fam = graph.nodes
      .filter((n) => n.kind === 'family' && n.label.toLowerCase().includes(term))
      .map((n) => ({ id: n.id, label: n.label, kind: 'Family', glyph: 'g g-family' }));
    const feats = items
      .filter(
        (i) => i.title.toLowerCase().includes(term) || i.products.some((p) => p.toLowerCase().includes(term)),
      )
      .slice(0, 6)
      .map((i) => ({ id: i.id, label: i.title, kind: 'Feature', glyph: `g g-${i.stage}` }));
    const docs = graph.nodes
      .filter(
        (n) =>
          n.kind === 'content' &&
          (n.label.toLowerCase().includes(term) || domainOf(n.link!.url).includes(term)),
      )
      .map((n) => ({
        id: n.id,
        label: n.label,
        kind: CONTENT_KIND[relTypeOf(n.link!.kind)],
        glyph: glyphOf(n),
      }));
    return [...fam, ...feats, ...docs].slice(0, 8);
  }, [term, graph, items]);

  const families = graph.nodes.filter((n) => n.kind === 'family');
  const focusFamily = focusNode?.family ?? '';
  const [pickFamily, setPickFamily] = useState('');
  // Travelling (on the map, by search or a connection) moves the family dropdown along.
  useEffect(() => setPickFamily(''), [focusFamily]);
  const goFamily = pickFamily || focusFamily;
  const familyFeatures = useMemo(
    () =>
      graph.nodes
        .filter((n) => n.kind === 'feature' && n.family === goFamily)
        .sort((a, b) => a.label.localeCompare(b.label)),
    [graph, goFamily],
  );
  const top = (
    <>
      <section className="rel-nav" aria-labelledby="flyto-h">
        <h2 className="eyebrow" id="flyto-h" style={{ padding: '0 8px' }}>
          Fly to
        </h2>
        <label className="searchbox rel-search">
          <SearchIcon />
          <span className="visually-hidden">Find a feature, family or source</span>
          <input
            type="search"
            placeholder="Feature, family or source…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {term ? (
          <ul className="rel-results" aria-label="Fly to results">
            {results.map((r) => (
              <li key={r.id}>
                <button className="row" type="button" onClick={() => travel(r.id)}>
                  <span className={r.glyph} />
                  <span className="label">{r.label}</span>
                  <span className="num">{r.kind}</span>
                </button>
              </li>
            ))}
            {results.length === 0 && <li className="muted rel-noresult">Nothing matches.</li>}
          </ul>
        ) : (
          <div className="rel-jumps">
            {families.map((f) => (
              <button key={f.id} className="fchip" type="button" onClick={() => travel(f.id)}>
                {f.label}
              </button>
            ))}
          </div>
        )}
      </section>
      <section className="rel-nav" aria-labelledby="hops-h">
        <h2 className="eyebrow" id="hops-h" style={{ padding: '0 8px' }}>
          Neighbourhood of focus
        </h2>
        <div className="segmented rel-hops" role="group" aria-label="Neighbourhood depth">
          {HOPS.map((h) => (
            <button
              key={h.v}
              className="seg"
              type="button"
              aria-pressed={hops === h.v}
              onClick={() => setHops(h.v)}
            >
              {h.label}
            </button>
          ))}
        </div>
        <span className="rel-hint">Everything further away fades back.</span>
      </section>
      <section className="rel-nav" aria-labelledby="layout-h">
        <h2 className="eyebrow" id="layout-h" style={{ padding: '0 8px' }}>
          Layout
        </h2>
        <div className="segmented rel-hops" role="group" aria-label="Features drawn">
          {DENSITY.map((d) => (
            <button
              key={d}
              className="seg"
              type="button"
              aria-pressed={density === d}
              onClick={() => setDensity(d)}
            >
              {d === ALL_FEATURES ? 'All' : d.toLocaleString()}
            </button>
          ))}
        </div>
        <span className="rel-hint">
          Features drawn: the rest stay one search away. All is slower on older computers.
        </span>
        <label className="rel-spacing">
          <span>Spacing</span>
          <input
            type="range"
            min={1}
            max={3}
            step={0.1}
            value={spacing}
            aria-valuetext={`${spacing.toFixed(1)} times`}
            onChange={(e) => setSpacing(Number(e.target.value))}
          />
          <span className="num" aria-hidden="true">
            {spacing.toFixed(1)}×
          </span>
        </label>
        <label className="rel-check">
          <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
          Auto-rotate the map
        </label>
      </section>
    </>
  );

  // Connections of the focus, grouped as in the design.
  const groups = useMemo(() => {
    if (focusIdx === null || !focusNode) return [];
    const buckets = new Map<string, { n: RNode; score?: number }[]>();
    for (const { to, kind, score } of graph.adj[focusIdx]!) {
      const m = graph.nodes[to]!;
      const key =
        m.kind === 'family'
          ? 'Part of'
          : m.kind === 'content'
            ? 'Related content'
            : focusNode.kind === 'family'
              ? 'Features'
              : focusNode.kind === 'content'
                ? 'About'
                : kind === 'similar'
                  ? 'Similar features'
                  : 'Features';
      const list = buckets.get(key) ?? [];
      list.push({ n: m, ...(score ? { score } : {}) });
      buckets.set(key, list);
    }
    for (const list of buckets.values())
      list.sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.n.label.localeCompare(b.n.label));
    return ['Part of', 'About', 'Similar features', 'Features', 'Related content']
      .filter((k) => buckets.has(k))
      .map((k) => ({ label: k, items: buckets.get(k)! }));
  }, [graph, focusIdx, focusNode]);

  const inFocus = hop ? hop.size : graph.nodes.length;
  const item = focusNode?.item;
  const nearest = item
    ? lifecycleOf(item, today).sort(
        (a, b) =>
          Math.abs(Date.parse(a.date.value) - Date.parse(today)) -
          Math.abs(Date.parse(b.date.value) - Date.parse(today)),
      )[0]
    : undefined;

  const panel = (
    <SidePanel
      panel="detail"
      label="Details"
      className="rel-panel"
      marker={Boolean(focusNode)}
      name={{ labelledBy: 'rel-focus-h' }}
    >
      {!focusNode && (
        <div className="rel-card">
          <span className="eyebrow">Overview</span>
          <h2 id="rel-focus-h">The whole map</h2>
          <p className="muted detail-text">
            Families orbit the centre and their features cluster around them, features that read alike sit
            close together and are linked, and the docs, samples and articles of the feature you visit sit
            beside it. Pick any node to travel there.
          </p>
        </div>
      )}
      {focusNode && (
        <>
          <div className="rel-card">
            <span className="eyebrow">
              {focusNode.kind === 'family'
                ? 'Product family'
                : focusNode.kind === 'feature'
                  ? `Feature · ${focusNode.family}`
                  : CONTENT_KIND[relTypeOf(focusNode.link!.kind)]}
            </span>
            <h2 id="rel-focus-h">{focusNode.label}</h2>
            <span className="rel-sub">
              <span className={glyphOf(focusNode)} />
              {focusNode.kind === 'family'
                ? `${plural(graph.adj[focusIdx!]!.filter((a) => graph.nodes[a.to]!.kind === 'feature').length, 'feature')} on the map`
                : focusNode.kind === 'feature'
                  ? (LIFECYCLE_LABEL[item!.stage] ?? item!.stage)
                  : `${focusNode.link!.origin === 'microsoft' ? 'Microsoft' : 'Community'} · ${domainOf(focusNode.link!.url)}`}
            </span>
          </div>
          <details className="rel-why">
            <summary>How are these linked?</summary>
            <dl>
              <dt>Similar features</dt>
              <dd>
                A language model running inside the radar (all-MiniLM-L6-v2, nothing is sent elsewhere) reads
                each feature&apos;s title, products and summary, and turns it into a fingerprint of its
                meaning. Features whose fingerprints are at least 70% alike are linked, up to 4 each (65% and
                up to 8 for the one you selected). They don&apos;t need to share words: &ldquo;passkeys&rdquo;
                and &ldquo;passwordless sign-in&rdquo; read alike. Each one lists what it does share.
              </dd>
              <dt>Part of</dt>
              <dd>The product family the source files the feature under.</dd>
              <dt>Related content</dt>
              <dd>
                Docs, samples, articles and answered questions found by searching Microsoft Learn, DevBlogs,
                GitHub and Stack Overflow for the feature, and kept only when they read like it.
              </dd>
              <dt>Where things sit</dt>
              <dd>
                Each feature sits beside its family, close to the features of that family that read alike.
              </dd>
            </dl>
          </details>
          {item && (
            <ol className="lifecycle" aria-label="Lifecycle">
              {lifecycleOf(item, today).map((s) => (
                <li key={`${s.stage}:${s.date.value}`} className={s.now ? 'now' : s.planned ? 'planned' : ''}>
                  <span className={`g g-${s.stage}`} />
                  <span className="stage">{LIFECYCLE_LABEL[s.stage]}</span>
                  <span className="date">{monthDate(s.date)}</span>
                  {s.now && <span className="badge-now">Now</span>}
                  {s.planned && <span className="badge-planned">Planned</span>}
                </li>
              ))}
            </ol>
          )}
          {focusNode.link && (
            <a
              className="btn"
              href={focusNode.link.url}
              target="_blank"
              rel="noopener noreferrer"
              style={{ alignSelf: 'flex-start' }}
            >
              Open on {domainOf(focusNode.link.url)}
              <ExternalIcon />
              <span className="visually-hidden"> (opens in a new tab)</span>
            </a>
          )}
          {groups.map((g) => (
            <section key={g.label} className="rel-conns" aria-labelledby={`conn-${g.label}`}>
              <div className="detail-section-head">
                <h3 className="eyebrow" id={`conn-${g.label}`}>
                  {g.label}
                </h3>
                <span className="num">{g.items.length.toLocaleString()}</span>
              </div>
              <ul>
                {(showAll ? g.items : g.items.slice(0, LIST_CAP)).map(({ n, score }) => (
                  <li key={n.id}>
                    <button className="conn" type="button" onClick={() => travel(n.id)}>
                      <span className={glyphOf(n)} />
                      <span className="conn-text">
                        <span className="conn-name">{n.label}</span>
                        <span className="conn-sub">{subOf(n, score)}</span>
                        {g.label === 'Similar features' && (
                          <span className="conn-why">{whyOf(focusNode, n)}</span>
                        )}
                      </span>
                      <ChevronRight />
                    </button>
                  </li>
                ))}
              </ul>
              {g.items.length > LIST_CAP && (
                <button type="button" className="link-btn" onClick={() => setShowAll((v) => !v)}>
                  {showAll ? 'Show fewer' : `Show all ${g.items.length.toLocaleString()}`}
                </button>
              )}
            </section>
          ))}
          {focusNode.kind === 'feature' && res?.id === anchor && res?.data && !res.data.tracked && (
            <p className="muted detail-text">
              Related content is collected for active features (planned, in preview or rolling out) dated in
              the last 12 months.
            </p>
          )}
          {item && (
            <div className="rel-links">
              <Link
                className="btn"
                href={`/${serializeState({ ...state, item: item.id, quarter: quarterStart(nearest?.date.value ?? today) })}`}
              >
                Open in quarter view
              </Link>
              <Link
                className="btn"
                data-tip="See this feature as a bar from announcement to release, next to related features."
                href={`/timeline${serializeState({ ...state, item: item.id })}`}
              >
                Show on timeline
              </Link>
              <WatchButton id={item.id} title={item.title} />
            </div>
          )}
        </>
      )}
    </SidePanel>
  );

  return (
    <>
      {renderRail(top)}
      <main className="content rel-main" id="main" tabIndex={-1} aria-labelledby="rel-h">
        <h1 className="visually-hidden" id="rel-h">
          Relations: 3D map (experimental)
        </h1>
        <div className="rel-mode">
          <span className="badge-experimental">Experimental</span>
          <span className="muted">The 3D map of every feature.</span>
          <button type="button" className="link-btn" onClick={() => onChange({ map: undefined })}>
            Back to the neighbourhood
          </button>
        </div>
        <div className="rel-goto" role="group" aria-label="Go to">
          <span className="eyebrow" aria-hidden="true">
            Go to
          </span>
          <label className="rel-goto-field">
            <span className="visually-hidden">Family</span>
            <select
              className="field"
              value={goFamily}
              onChange={(e) => {
                setPickFamily(e.target.value);
                if (e.target.value) travel(familyId(e.target.value));
                else travel(null);
              }}
            >
              <option value="">Whole map</option>
              {families.map((n) => (
                <option key={n.id} value={n.family}>
                  {n.label}
                </option>
              ))}
            </select>
          </label>
          <label className="rel-goto-field rel-goto-feature">
            <span className="visually-hidden">Feature</span>
            <select
              className="field"
              value={focusNode?.kind === 'feature' ? focusNode.id : ''}
              disabled={!goFamily}
              onChange={(e) => e.target.value && travel(e.target.value)}
            >
              <option value="">
                {goFamily ? `Feature in ${goFamily} (${familyFeatures.length})` : 'Pick a family first'}
              </option>
              {familyFeatures.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div
          className="rmap"
          ref={host}
          tabIndex={0}
          aria-label="3D relation map. Arrow keys orbit and tilt, plus and minus zoom, Home goes back to the overview. Use Fly to, or the connections in the focus panel, to travel."
          onKeyDown={onKey}
          onPointerEnter={() => scene.current?.setPointerOver(true)}
          onPointerLeave={() => {
            scene.current?.setPointerOver(false);
            drag.current = null;
            setHover(null);
          }}
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('button, a, nav')) return;
            drag.current = { x: e.clientX, y: e.clientY, moved: 0 };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (d) {
              const dx = e.clientX - d.x;
              const dy = e.clientY - d.y;
              d.x = e.clientX;
              d.y = e.clientY;
              d.moved += Math.abs(dx) + Math.abs(dy);
              if (d.moved > 4) {
                if (!host.current!.hasPointerCapture(e.pointerId))
                  host.current!.setPointerCapture(e.pointerId);
                scene.current?.orbit(dx * DRAG.yaw);
                scene.current?.tilt(dy * DRAG.pitch);
              }
              return;
            }
            if ((e.target as HTMLElement).closest('button, a, nav')) return;
            const i = scene.current?.pick(...local(e)) ?? null;
            if (i !== hover) setHover(i);
          }}
          onPointerUp={(e) => {
            const d = drag.current;
            drag.current = null;
            if (!d || d.moved > 4) return;
            const i = scene.current?.pick(...local(e));
            if (i !== null && i !== undefined) travel(graph.nodes[i]!.id);
          }}
          style={{ cursor: hover !== null ? 'pointer' : 'grab' }}
        >
          {!webgl && <p className="rel-nowebgl">This view needs WebGL, which this browser has turned off.</p>}
          <div className="rel-labels" aria-hidden="true">
            {labels.map((i) => {
              const n = graph.nodes[i]!;
              return (
                <span
                  key={n.id}
                  ref={(el) => {
                    if (el) labelEls.current.set(i, el);
                    else labelEls.current.delete(i);
                  }}
                  className={`rel-label ${n.kind}${i === focusIdx ? ' focus' : ''}`}
                >
                  {n.kind === 'family' ? n.label.toUpperCase() : short(n.label)}
                </span>
              );
            })}
          </div>

          <nav className="rel-path" aria-label="Path travelled">
            <span className="eyebrow">Path</span>
            <button className="crumb" type="button" onClick={() => travel(null)}>
              Overview
            </button>
            {trail.map((t, i) => (
              <span key={t.id} className="crumb-step">
                <span aria-hidden="true" className="crumb-sep">
                  ›
                </span>
                {i === trail.length - 1 ? (
                  <span aria-current="location" className="crumb-now">
                    {short(t.label, 40)}
                  </span>
                ) : (
                  <button className="crumb" type="button" onClick={() => travel(t.id)}>
                    {short(t.label, 28)}
                  </button>
                )}
              </span>
            ))}
          </nav>
          <div className="rel-help" aria-hidden="true">
            <span>
              <strong>Drag</strong> to orbit
            </span>
            <span>
              <strong>Scroll</strong> to zoom
            </span>
            <span>
              <strong>Click</strong> a node to travel
            </span>
          </div>

          <div className="rel-controls" role="group" aria-label="Camera controls">
            <div className="rel-pad">
              <span />
              <button
                className="ctl"
                type="button"
                aria-label="Tilt up"
                onClick={() => scene.current?.tilt(0.22)}
              >
                <Icon d="M3 10.1 8 5l5 5.1" />
              </button>
              <span />
              <button
                className="ctl"
                type="button"
                aria-label="Orbit left"
                onClick={() => scene.current?.orbit(-0.4)}
              >
                <ChevronLeft />
              </button>
              <button
                className="ctl"
                type="button"
                aria-label="Back to overview"
                onClick={() => travel(null)}
              >
                <Icon d="M2.5 7.5 8 3l5.5 4.5M4 6.5V13h8V6.5" size={16} />
              </button>
              <button
                className="ctl"
                type="button"
                aria-label="Orbit right"
                onClick={() => scene.current?.orbit(0.4)}
              >
                <ChevronRight />
              </button>
              <span />
              <button
                className="ctl"
                type="button"
                aria-label="Tilt down"
                onClick={() => scene.current?.tilt(-0.22)}
              >
                <Icon d="M3 5.9 8 11l5-5.1" />
              </button>
              <span />
            </div>
            <div className="rel-zoom">
              <button
                className="ctl"
                type="button"
                aria-label="Zoom in"
                onClick={() => scene.current?.zoom(0.65)}
              >
                <Icon d="M8 3v10M3 8h10" />
              </button>
              <button
                className="ctl"
                type="button"
                aria-label="Zoom out"
                onClick={() => scene.current?.zoom(1.55)}
              >
                <Icon d="M3 8h10" />
              </button>
              <button
                className="ctl"
                type="button"
                aria-label="Auto-orbit"
                aria-pressed={auto}
                onClick={() => setAuto((a) => !a)}
              >
                <Icon d="M13 8a5 5 0 1 1-1.6-3.7M13 2.5v2.8h-2.8" size={16} />
              </button>
            </div>
          </div>

          <div className="rel-legend">
            <button
              type="button"
              className="link-btn rel-legend-toggle"
              aria-expanded={legendOpen}
              aria-controls="rel-legend-keys"
              onClick={() => setLegendOpen(!legendOpen)}
            >
              Legend
            </button>
            {legendOpen && (
              <div className="rel-legend-keys" id="rel-legend-keys">
                <span>
                  <span className="g g-family" />
                  Product family
                </span>
                <span>
                  <span className="lg-sphere" />
                  Feature, coloured by status
                </span>
                <span>
                  <span className="g g-content" />
                  Microsoft source
                </span>
                <span>
                  <span className="g g-content g-community" />
                  Community source
                </span>
                <span>
                  <span className="lg-line" />
                  Similar (reads alike)
                </span>
              </div>
            )}
            <span className="rel-count" aria-live="polite">
              {focusNode
                ? `Showing ${inFocus.toLocaleString()} of ${graph.nodes.length.toLocaleString()} nodes in focus`
                : `${plural(graph.nodes.length, 'node')}`}
              {graph.shown < graph.total &&
                ` · ${graph.shown.toLocaleString()} of ${graph.total.toLocaleString()} features drawn: filter to see others`}
              {meaning === null && ' · the meaning map is not available, so similar links are missing'}
            </span>
          </div>
        </div>
      </main>
      {panel}
    </>
  );
}
