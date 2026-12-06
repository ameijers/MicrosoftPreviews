import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { quarterStart, trimProductPrefix, type ItemSummary } from '@radar/shared';
import { LIFECYCLE_LABEL } from '../facets';
import { STAGE_SHORT } from '../quarter';
import { serializeState, type ViewState, type Zoom } from '../state';
import {
  axisPct,
  groupRows,
  monthDate,
  QUARTER_COUNT,
  quarterCounts,
  quarterIndex,
  rowOf,
  shownRows,
  YEARS,
  ZOOM_LABEL,
  ZOOM_WIDTH,
  type TimelineRow,
} from '../timeline';
import { CLEARED } from './ActiveFilters';
import { Link } from './common';
import { ChevronRight } from './icons';
import { WatchButton } from './WatchButton';

/** Rows a family shows at first, and how many more each "Show more" adds. */
const FAMILY_CAP = 10;
const MORE_STEP = 50;

const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

function describe(r: TimelineRow): string {
  const parts = r.milestones.map(
    (m) => `${STAGE_SHORT[m.stage] ?? m.stage}${m.planned ? ' planned for' : ''} ${monthDate(m.date)}`,
  );
  return `${r.item.title}: ${parts.join(', ')}`;
}

function Track({ r, selected, onSelect }: { r: TimelineRow; selected: boolean; onSelect: () => void }) {
  return (
    // The name button is the accessible control for the row; the track is a larger mouse target.
    <div className={`trk${selected ? ' sel' : ''}`} aria-hidden="true" onClick={onSelect}>
      {r.segs.map((s, i) => (
        <span
          key={i}
          className={`bar bar-${s.stage}${s.planned ? ' planned' : ''}${s.open ? ' open' : ''}${s.clipped ? ' clipped' : ''}`}
          style={{ left: `${s.left}%`, width: `${s.width}%` }}
        />
      ))}
      {r.marks.map((m, i) => (
        <span key={i} className={`diamond bar-${m.stage}`} style={{ left: `${m.left}%` }} />
      ))}
      {r.retire !== undefined && <span className="ret-tick" style={{ left: `${r.retire}%` }} />}
      {selected && r.last && (
        <span className="trk-label" style={{ left: `${r.last.left}%` }}>
          {r.last.text}
        </span>
      )}
    </div>
  );
}

interface Props {
  items: ItemSummary[];
  state: ViewState;
  today: string;
  selected?: string;
  relatedCount: (id: string) => number;
  onChange: (patch: Partial<ViewState>, opts?: { replace?: boolean }) => void;
  onSelect: (id: string) => void;
  filters?: ReactNode;
}

export function TimelineView({
  items,
  state,
  today,
  selected,
  relatedCount,
  onChange,
  onSelect,
  filters,
}: Props) {
  const rows = useMemo(
    () => items.map((i) => rowOf(i, today)).filter((r): r is TimelineRow => r !== undefined),
    [items, today],
  );
  const groups = useMemo(() => groupRows(rows), [rows]);
  const counts = useMemo(() => quarterCounts(rows), [rows]);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [limits, setLimits] = useState<Record<string, number>>({});

  const current = (selected && rows.find((r) => r.item.id === selected)) || undefined;
  const sel = current ?? (groups[0] ? shownRows(groups[0], FAMILY_CAP)[0] : undefined);

  // Scrolling: the overview frame follows the visible part of the track.
  const scroller = useRef<HTMLDivElement>(null);
  const [win, setWin] = useState({ left: 0, width: 1 });
  const measure = useCallback(() => {
    const el = scroller.current;
    if (el && el.scrollWidth)
      setWin({ left: el.scrollLeft / el.scrollWidth, width: el.clientWidth / el.scrollWidth });
  }, []);
  const pending = useRef<number | undefined>(undefined);
  const scrollTo = useCallback(
    (pct: number) => {
      const el = scroller.current;
      if (!el) return;
      el.scrollLeft = Math.max(0, (pct / 100) * el.scrollWidth - el.clientWidth * 0.3);
      measure();
    },
    [measure],
  );
  const jump = (pct: number) => {
    // At 5 years everything is visible: zoom in to 2 years first, then scroll.
    if (state.zoom === '5y') {
      pending.current = pct;
      onChange({ zoom: '2y' }, { replace: true });
    } else scrollTo(pct);
  };
  useLayoutEffect(() => {
    if (pending.current !== undefined) {
      scrollTo(pending.current);
      pending.current = undefined;
    } else measure();
  }, [state.zoom, scrollTo, measure]);

  // Opened from another view with a feature: bring its row into view, and today into view when zoomed.
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current || rows.length === 0) return;
    arrived.current = true;
    if (state.zoom !== '5y') scrollTo(axisPct(today));
    if (current) document.getElementById(`tl-${current.item.id}`)?.scrollIntoView({ block: 'center' });
  }, [rows.length, current, state.zoom, today, scrollTo]);

  const todayL = axisPct(today);
  const todayQ = quarterIndex(today);
  const max = Math.max(1, ...counts);
  const ga = rows.filter((r) => r.milestones.some((m) => m.stage === 'ga' && !m.planned)).length;

  const shown = groups.map((g) => ({
    g,
    open: !collapsed.has(g.family),
    limit: limits[g.family] ?? FAMILY_CAP,
  }));

  const toggle = (family: string) =>
    setCollapsed((c) => {
      const n = new Set(c);
      if (n.has(family)) n.delete(family);
      else n.add(family);
      return n;
    });

  // Links from the selected-feature strip keep the filters.
  const nearest = sel
    ? [...sel.milestones].sort(
        (a, b) =>
          Math.abs(Date.parse(a.date.value) - Date.parse(today)) -
          Math.abs(Date.parse(b.date.value) - Date.parse(today)),
      )[0]
    : undefined;
  const quarterHref = sel
    ? `/${serializeState({ ...state, item: sel.item.id, quarter: quarterStart(nearest?.date.value ?? today) })}`
    : '/';
  const relationsHref = sel ? `/relations${serializeState({ ...state, item: sel.item.id })}` : '/relations';
  const related = sel ? relatedCount(sel.item.id) : 0;

  return (
    <>
      <div className="qhead">
        <div className="qtitle">
          <h1>2024 – 2028</h1>
          <span aria-live="polite">
            {plural(rows.length, 'feature')} · {ga.toLocaleString()} generally available ·{' '}
            {(rows.length - ga).toLocaleString()} in preview, rolling out or announced
          </span>
        </div>
        <div className="qmeta">
          <button className="btn" type="button" onClick={() => jump(todayL)}>
            <span className="today-mark" aria-hidden="true" />
            Jump to today
          </button>
          <div className="segmented" role="group" aria-label="Zoom">
            <span className="segmented-label" aria-hidden="true">
              Zoom
            </span>
            {(Object.keys(ZOOM_LABEL) as Zoom[]).map((z) => (
              <button
                key={z}
                className="seg"
                type="button"
                aria-pressed={state.zoom === z}
                onClick={() => onChange({ zoom: z }, { replace: true })}
              >
                {ZOOM_LABEL[z]}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filters}

      <section className="tl" aria-label="Lifecycle timeline">
        <div className="tl-names">
          <div className="tl-corner eyebrow">Feature</div>
          {shown.map(({ g, open, limit }) => {
            const list = open ? shownRows(g, limit, sel?.item.id) : [];
            return (
              <div
                key={g.family}
                role="group"
                aria-label={`${g.family}, ${plural(g.rows.length, 'feature')}`}
              >
                <button
                  className="grpbtn"
                  type="button"
                  aria-expanded={open}
                  onClick={() => toggle(g.family)}
                >
                  <span className={`chev${open ? ' open' : ''}`}>
                    <ChevronRight size={12} />
                  </span>
                  <span style={{ flex: 1 }}>{g.family}</span>
                  <span className="num">{g.rows.length.toLocaleString()}</span>
                </button>
                {list.map((r) => {
                  const isSel = r.item.id === sel?.item.id;
                  return (
                    <button
                      key={r.item.id}
                      id={`tl-${r.item.id}`}
                      className={`namebtn${isSel ? ' sel' : ''}`}
                      type="button"
                      aria-pressed={isSel}
                      aria-label={describe(r)}
                      title={r.item.title}
                      onClick={() => onSelect(r.item.id)}
                    >
                      <span className={`g g-${r.item.stage}`} />
                      <span className="namebtn-text">
                        <span className="namebtn-name">
                          {trimProductPrefix(r.item.title, r.item.products[0] ?? '')}
                        </span>
                        <span className="namebtn-sub">{r.item.products[0] ?? g.family}</span>
                      </span>
                    </button>
                  );
                })}
                {open && g.rows.length > FAMILY_CAP && (
                  <div className="tl-more">
                    {limit < g.rows.length && (
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => setLimits((l) => ({ ...l, [g.family]: limit + MORE_STEP }))}
                      >
                        Show {Math.min(MORE_STEP, g.rows.length - limit)} more
                        <span className="visually-hidden"> in {g.family}</span>
                      </button>
                    )}
                    {limit > FAMILY_CAP && (
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => setLimits((l) => ({ ...l, [g.family]: FAMILY_CAP }))}
                      >
                        Show fewer<span className="visually-hidden"> in {g.family}</span>
                      </button>
                    )}
                    <span className="num">
                      {Math.min(limit, g.rows.length).toLocaleString()} of {g.rows.length.toLocaleString()}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {/* Focusable so the track can be scrolled with the arrow keys. */}
        <div
          className="tl-scroll"
          ref={scroller}
          onScroll={measure}
          tabIndex={0}
          role="region"
          aria-label="Timeline track: scroll sideways to move through the years"
        >
          <div className="tl-track" style={{ width: `${ZOOM_WIDTH[state.zoom]}%` }}>
            <div className="tl-years" aria-hidden="true">
              {YEARS.map((y) => (
                <div key={y}>{y}</div>
              ))}
            </div>
            <div className="tl-quarters" aria-hidden="true">
              {Array.from({ length: QUARTER_COUNT }, (_, i) => (
                <div key={i} className={i % 4 === 0 ? 'year-start' : ''}>
                  Q{(i % 4) + 1}
                </div>
              ))}
            </div>
            <div className="tl-body">
              <div className="tl-grid" aria-hidden="true">
                {Array.from({ length: QUARTER_COUNT }, (_, i) => (
                  <div key={i} className={i % 4 === 0 ? 'year-start' : ''} />
                ))}
              </div>
              {shown.map(({ g, open, limit }) => (
                <div key={g.family}>
                  <div className="tl-grprow" />
                  {open &&
                    shownRows(g, limit, sel?.item.id).map((r) => (
                      <Track
                        key={r.item.id}
                        r={r}
                        selected={r.item.id === sel?.item.id}
                        onSelect={() => onSelect(r.item.id)}
                      />
                    ))}
                  {open && g.rows.length > FAMILY_CAP && <div className="tl-more-row" />}
                </div>
              ))}
            </div>
            {todayL > 0 && todayL < 100 && (
              <>
                <div className="tl-today" aria-hidden="true" style={{ left: `${todayL}%` }} />
                <span className="tl-today-tag" style={{ left: `${todayL}%` }}>
                  Today
                </span>
              </>
            )}
          </div>
        </div>
        {rows.length === 0 && (
          <div className="board-empty tl-empty">
            <strong>Nothing matches these filters</strong>
            <span className="muted">Loosen an exclusion, or clear the search.</span>
            <button className="btn" type="button" onClick={() => onChange({ ...CLEARED, q: '' })}>
              Clear all filters
            </button>
          </div>
        )}
      </section>

      {sel && (
        <section className="tl-strip" aria-labelledby="tl-sel">
          <div className="tl-strip-name">
            <span className="eyebrow">
              {sel.item.productFamily}
              {sel.item.products[0] ? ` · ${sel.item.products[0]}` : ''}
            </span>
            <h2 id="tl-sel">{sel.item.title}</h2>
          </div>
          <ol className="tl-stages" aria-label="Lifecycle">
            {sel.milestones.map((m) => (
              <li key={`${m.stage}${m.date.value}`} className={m.planned ? 'planned' : ''}>
                <span className={`g g-${m.stage}`} />
                <span>{LIFECYCLE_LABEL[m.stage] ?? m.stage}</span>
                <span className="muted">
                  {m.planned ? 'planned ' : ''}
                  {monthDate(m.date)}
                </span>
              </li>
            ))}
          </ol>
          <span className="muted tl-related">{plural(related, 'related link')} indexed</span>
          <div className="tl-strip-links">
            <Link className="btn" href={quarterHref}>
              Open in quarter view
            </Link>
            <Link className="btn" href={relationsHref}>
              Explore relations
            </Link>
            <WatchButton id={sel.item.id} title={sel.item.title} />
          </div>
        </section>
      )}

      <section className="tl-overview" aria-labelledby="tl-ov">
        <div className="tl-overview-head">
          <h3 className="eyebrow" id="tl-ov">
            Milestones per quarter
          </h3>
          <span className="muted">Click a quarter to jump there</span>
        </div>
        <div className="tl-ov-chart">
          <div className="tl-ov-bars">
            {counts.map((n, i) => (
              <button
                key={i}
                type="button"
                className="ov"
                aria-label={`Q${(i % 4) + 1} ${YEARS[0]! + Math.floor(i / 4)}: ${plural(n, 'milestone')}. Jump there`}
                onClick={() => jump((i / QUARTER_COUNT) * 100)}
              >
                <span
                  className={i === todayQ ? 'now' : i > todayQ ? 'future' : ''}
                  style={{ height: Math.max(3, Math.round((n / max) * 52)) }}
                />
              </button>
            ))}
          </div>
          <div
            className="tl-ov-window"
            aria-hidden="true"
            style={{ left: `${win.left * 100}%`, width: `${Math.min(1, win.width) * 100}%` }}
          />
          <div className="tl-ov-years" aria-hidden="true">
            {YEARS.map((y) => (
              <span key={y}>{y}</span>
            ))}
          </div>
        </div>
      </section>

      <ul className="legend" aria-label="Legend">
        <li>
          <span className="lg-bar bar-private-preview" />
          Private preview
        </li>
        <li>
          <span className="lg-bar bar-public-preview" />
          Public preview
        </li>
        <li>
          <span className="lg-bar bar-rolling-out" />
          Rolling out
        </li>
        <li>
          <span className="lg-bar bar-ga" />
          Generally available
        </li>
        <li>
          <span className="lg-tick" />
          Retirement
        </li>
        <li>
          <span className="lg-bar bar-ga planned" />
          Announced, not yet reached
        </li>
        <li className="note">
          Each family first shows {FAMILY_CAP} features: those with several stages and milestones closest to
          today.
        </li>
      </ul>
    </>
  );
}
