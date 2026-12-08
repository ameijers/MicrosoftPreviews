// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { ItemSummary, Stage } from '@radar/shared';
import { LIFECYCLE_LABEL } from '../facets';
import { useMeaning } from '../meaning';
import {
  BOX,
  LINK_MIN,
  neighbourhoodOf,
  shortName,
  wrapLabel,
  type NLink,
  type NNode,
} from '../neighbourhood';
import { milestonesOf } from '../quarter';
import type { ViewState } from '../state';
import { monthDate } from '../timeline';

/** Status colours from the theme, so the map follows light and dark mode. */
const STATUS_FILL: Record<Stage, string> = {
  planned: 'var(--faint)',
  'private-preview': 'var(--st-private)',
  'public-preview': 'var(--st-public)',
  'rolling-out': 'var(--st-rolling)',
  ga: 'var(--st-ga)',
  retiring: 'var(--st-retire)',
  cancelled: 'var(--st-none)',
  unknown: 'var(--st-none)',
};
import { reasonOf } from './SimilarFeatures';

const SUGGEST = 8;
const FIND_MAX = 8;
const TRAIL_MAX = 6;
const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Features with a milestone soon: good places to start. */
function suggestions(items: ItemSummary[], today: string): { item: ItemSummary; when: string }[] {
  const out: { item: ItemSummary; date: string; when: string }[] = [];
  for (const item of items) {
    const next = milestonesOf(item)
      .filter((m) => m.date.value > today)
      .sort((a, b) => a.date.value.localeCompare(b.date.value))[0];
    if (next)
      out.push({
        item,
        date: next.date.value,
        when: `${LIFECYCLE_LABEL[next.stage] ?? next.stage} · ${monthDate(next.date)}`,
      });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date)).slice(0, SUGGEST);
}

interface Label {
  r: number;
  anchor: 'start' | 'middle' | 'end';
  dx: number;
  dy: number;
  /** Line height. */
  lh: number;
  /** Empty when it would overlap a label already placed (the tooltip still names it). */
  lines: string[];
}

/**
 * Where each node's name goes. Names wrap onto two lines, and around the middle a "Product:" prefix
 * that only repeats the product is left out. The middle and the inner ring are placed first; an
 * outer-ring name that would overlap one already placed is left out.
 */
function layoutLabels(nodes: NNode[]): Map<string, Label> {
  const out = new Map<string, Label>();
  const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
  for (const n of [...nodes].sort((a, b) => a.ring - b.ring)) {
    const left = n.x < BOX.w / 2 - 20;
    const right = n.x > BOX.w / 2 + 20;
    const r = n.ring === 0 ? 18 : n.ring === 1 ? 10 : 7;
    const anchor = n.ring === 0 ? 'middle' : left ? 'end' : right ? 'start' : 'middle';
    const dx = n.ring === 0 ? 0 : left ? -(r + 6) : right ? r + 6 : 0;
    // As long as the side it's on has room for (about 0.56 em per character).
    const room = anchor === 'end' ? n.x + dx : anchor === 'start' ? BOX.w - n.x - dx : BOX.w;
    const em = n.ring === 0 ? 17 : n.ring === 1 ? 13.5 : 11.5;
    const char = em * 0.56;
    const fits = Math.floor((room - 8) / char);
    let lines = wrapLabel(
      n.ring === 0 ? n.item.title : shortName(n.item),
      Math.min(fits, n.ring === 0 ? 60 : n.ring === 1 ? 34 : 26),
    );
    const lh = em * 1.15;
    const extra = (lines.length - 1) * lh;
    // First line's baseline: side labels centre on the node, others grow away from it.
    const dy =
      n.ring === 0
        ? r + 22
        : anchor === 'middle'
          ? n.y < BOX.h / 2
            ? -(r + 8) - extra
            : r + 16
          : 4 - extra / 2;
    const w = Math.max(...lines.map((l) => l.length)) * char;
    const x = n.x + dx;
    const box = {
      x0: anchor === 'end' ? x - w : anchor === 'start' ? x : x - w / 2,
      x1: anchor === 'end' ? x : anchor === 'start' ? x + w : x + w / 2,
      y0: n.y + dy - em * 0.8,
      y1: n.y + dy + extra + em * 0.25,
    };
    const hits = placed.some((p) => box.x0 < p.x1 && box.x1 > p.x0 && box.y0 < p.y1 && box.y1 > p.y0);
    if (n.ring === 2 && hits) lines = [];
    else placed.push(box);
    out.set(n.id, { r, anchor, dx, dy, lh, lines });
  }
  return out;
}

interface Props {
  /** Features that pass the filters. */
  items: ItemSummary[];
  /** Every feature the app shows (the focus may be filtered out and still be the centre). */
  all: Map<string, ItemSummary>;
  state: ViewState;
  today: string;
  onSelect: (id: string) => void;
  onChange: (patch: Partial<ViewState>) => void;
  filters: ReactNode;
}

/**
 * Relations: the neighbourhood of one feature, flat and readable. Its similar features sit around it
 * (closer and with a thicker line when more alike) and theirs on an outer ring; picking any of them
 * moves it to the middle. The details panel beside it lists the same links with what they share.
 */
export function NeighbourhoodView({ items, all, state, today, onSelect, onChange, filters }: Props) {
  const graph = useMeaning();
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const at = useMemo(() => new Map(graph?.ids.map((id, i) => [id, i]) ?? []), [graph]);
  const focus = state.item ? all.get(state.item) : undefined;
  const hood = useMemo(
    () => (graph && focus ? neighbourhoodOf(graph, at, focus, byId) : undefined),
    [graph, at, focus, byId],
  );
  const [hover, setHover] = useState<string>();
  const [query, setQuery] = useState('');
  const [trail, setTrail] = useState<{ id: string; title: string }[]>([]);
  useEffect(() => {
    if (!focus) return;
    setTrail((t) => {
      const i = t.findIndex((x) => x.id === focus.id);
      return (i >= 0 ? t.slice(0, i + 1) : [...t, { id: focus.id, title: focus.title }]).slice(-TRAIL_MAX);
    });
    setHover(undefined);
  }, [focus]);

  const found = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return items
      .filter((i) => {
        const hay = `${i.title} ${i.products.join(' ')} ${i.productFamily}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      })
      .slice(0, FIND_MAX);
  }, [items, query]);
  const starts = useMemo(() => suggestions(items, today), [items, today]);
  const pick = (id: string) => {
    setQuery('');
    onSelect(id);
  };

  const nodeOf = new Map(hood?.nodes.map((n) => [n.id, n]) ?? []);
  const labels = useMemo(() => layoutLabels(hood?.nodes ?? []), [hood]);
  const lit = (l: NLink) => hover !== undefined && (l.a === hover || l.b === hover);
  const hovered = hover ? nodeOf.get(hover) : undefined;
  const why = (n: NNode) => {
    const other = n.ring === 2 ? nodeOf.get(n.parent!)?.item : focus;
    if (!other || n.ring === 0) return '';
    return `${Math.round((n.score ?? 0) * 100)}% alike${n.ring === 2 ? ` with “${short(other.title, 40)}”` : ''} · ${reasonOf(other, n.item)}`;
  };
  const keyed = (id: string) => (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      pick(id);
    }
  };

  return (
    <div className="hood">
      <div className="topics-head">
        <div>
          <h1 className="display">Relations</h1>
          <p className="muted">
            How features connect by meaning. The selected feature is in the middle; features that read alike
            sit around it, closer and with a thicker line when more alike.
          </p>
        </div>
        <div className="topics-controls">
          <div className="hood-find">
            <input
              type="search"
              className="topics-find"
              placeholder="Find a feature…"
              aria-label="Find a feature"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {found.length > 0 && (
              <ul className="hood-results" aria-label="Matching features">
                {found.map((i) => (
                  <li key={i.id}>
                    <button type="button" onClick={() => pick(i.id)}>
                      <span className={`g g-${i.stage}`} />
                      <span>{i.title}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <button type="button" className="btn" onClick={() => onChange({ map: '3d' })}>
            3D map <span className="badge-experimental">Experimental</span>
          </button>
        </div>
      </div>
      {filters}

      {trail.length > 1 && (
        <nav className="hood-trail" aria-label="Path">
          {trail.map((t, i) => (
            <span key={t.id}>
              {i > 0 && <span aria-hidden="true"> › </span>}
              {t.id === focus?.id ? (
                <strong aria-current="true">{short(t.title, 40)}</strong>
              ) : (
                <button type="button" className="link-btn" onClick={() => pick(t.id)}>
                  {short(t.title, 40)}
                </button>
              )}
            </span>
          ))}
        </nav>
      )}

      {!focus && (
        <section className="hood-start" aria-labelledby="start-h">
          <h2 id="start-h">Pick a feature to start</h2>
          <p className="muted">
            Search above, pick one from any other view, or start from a feature with a milestone coming up:
          </p>
          <ul>
            {starts.map(({ item, when }) => (
              <li key={item.id}>
                <button type="button" className="conn" onClick={() => pick(item.id)}>
                  <span className={`g g-${item.stage}`} />
                  <span className="conn-text">
                    <span className="conn-name">{item.title}</span>
                    <span className="conn-sub">
                      {item.productFamily} · {when}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {focus && graph === undefined && <p className="muted">Loading the meaning map…</p>}
      {focus && graph === null && (
        <p className="muted">The meaning map isn&apos;t available yet: it&apos;s built after each refresh.</p>
      )}
      {focus && hood && hood.nodes.length === 1 && (
        <p className="muted">
          No feature that passes your filters reads closely alike ({Math.round(LINK_MIN * 100)}% or more).
        </p>
      )}

      {focus && hood && hood.nodes.length > 1 && (
        <figure className="hood-map">
          <svg
            viewBox={`0 0 ${BOX.w} ${BOX.h}`}
            role="group"
            aria-label={`Features like ${focus.title}`}
            onMouseLeave={() => setHover(undefined)}
          >
            <g className="hood-links">
              {hood.links.map((l) => {
                const a = nodeOf.get(l.a)!;
                const b = nodeOf.get(l.b)!;
                const toFocus = a.ring === 0 || b.ring === 0;
                return (
                  <line
                    key={`${l.a}|${l.b}`}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    className={`${toFocus ? 'main' : a.ring === 1 && b.ring === 1 ? 'side' : 'outer'}${lit(l) ? ' lit' : ''}`}
                    strokeWidth={1 + ((l.score - LINK_MIN) / (1 - LINK_MIN)) * 6}
                  />
                );
              })}
            </g>
            {hood.nodes.map((n) => {
              const { r, anchor, dx, dy, lh, lines } = labels.get(n.id)!;
              const desc = `${n.item.title}. ${LIFECYCLE_LABEL[n.item.stage] ?? n.item.stage}, ${n.item.productFamily}. ${why(n)}`;
              return (
                <g
                  key={n.id}
                  className={`hood-node ring-${n.ring}${hover === n.id ? ' hover' : ''}${hover && hover !== n.id && !hood.links.some((l) => lit(l) && (l.a === n.id || l.b === n.id)) ? ' dim' : ''}`}
                  style={{ transform: `translate(${n.x}px, ${n.y}px)` }}
                  {...(n.ring === 0
                    ? { 'aria-label': `In the middle: ${n.item.title}` }
                    : {
                        role: 'button',
                        tabIndex: 0,
                        'aria-label': `${desc} Move to the middle.`,
                        onClick: () => pick(n.id),
                        onKeyDown: keyed(n.id),
                      })}
                  onMouseEnter={() => setHover(n.id)}
                  onFocus={() => setHover(n.id)}
                >
                  <title>{n.item.title}</title>
                  {n.ring === 0 && <circle r={r + 8} className="halo" />}
                  <circle r={r} fill={STATUS_FILL[n.item.stage]} />
                  <text x={dx} y={dy} textAnchor={anchor} className={`lbl lbl-${n.ring}`}>
                    {lines.map((line, i) => (
                      <tspan key={i} x={dx} dy={i ? lh : 0}>
                        {line}
                      </tspan>
                    ))}
                  </text>
                </g>
              );
            })}
          </svg>
          <figcaption className="hood-caption" aria-live="polite">
            {hovered && hovered.ring > 0 ? (
              <>
                <strong>{hovered.item.title}</strong>
                <span>
                  {LIFECYCLE_LABEL[hovered.item.stage] ?? hovered.item.stage} · {hovered.item.productFamily} ·{' '}
                  {why(hovered)}
                </span>
              </>
            ) : (
              <span className="muted">
                Hover over a feature to see why it&apos;s linked; click it to move it to the middle. Outer
                ring: features like the inner ones. Colour is status.
              </span>
            )}
          </figcaption>
        </figure>
      )}
    </div>
  );
}
