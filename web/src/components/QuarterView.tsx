// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { useState, type ReactNode } from 'react';
import { addQuarters, trimProductPrefix } from '@radar/shared';
import { LIFECYCLE, LIFECYCLE_LABEL } from '../facets';
import {
  lanesOf,
  placement,
  shortDate,
  STAGE_SHORT,
  todayPercent,
  type Quarter,
  type QuarterMilestone,
} from '../quarter';
import { FIRST_QUARTER, LAST_QUARTER, type Lanes, type ViewState } from '../state';
import { CLEARED } from './ActiveFilters';
import { ChevronLeft, ChevronRight } from './icons';

/** How many milestones a lane shows before "Show all". */
const LANE_CAP = 8;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function Pill({
  m,
  q,
  selected,
  onSelect,
}: {
  m: QuarterMilestone;
  q: Quarter;
  selected: boolean;
  onSelect: () => void;
}) {
  const { start, span } = placement(m, q);
  const name = trimProductPrefix(m.item.title, m.item.products[0] ?? '');
  const stage = LIFECYCLE_LABEL[m.stage] ?? m.stage;
  return (
    <button
      type="button"
      className={`pill${m.planned ? ' planned' : ''}`}
      style={{ gridColumn: `${start} / span ${span}` }}
      aria-pressed={selected}
      aria-label={`${m.item.title}, ${stage}${m.planned ? ', planned for ' : ', '}${m.date.label}`}
      title={m.item.title}
      onClick={onSelect}
    >
      <span className={`g g-${m.stage}`} />
      <span className="pill-text">
        <span className="pill-name">{name}</span>
        <span className="pill-what">
          {STAGE_SHORT[m.stage] ?? stage} · {shortDate(m.date)}
        </span>
      </span>
    </button>
  );
}

interface Props {
  quarter: Quarter;
  visible: QuarterMilestone[];
  hidden: number;
  lanes: Lanes;
  selected?: string;
  today: string;
  onChange: (patch: Partial<ViewState>) => void;
  onSelect: (id: string) => void;
  /** The active filter bar, shown between the header and the board as in the design. */
  filters?: ReactNode;
}

export function QuarterView({
  quarter: q,
  visible,
  hidden,
  lanes,
  selected,
  today,
  onChange,
  onSelect,
  filters,
}: Props) {
  const [expanded, setExpanded] = useState<{ quarter: string; lanes: Set<string> }>({
    quarter: q.start,
    lanes: new Set(),
  });
  const open = expanded.quarter === q.start ? expanded.lanes : new Set<string>();
  const laneList = lanesOf(visible, lanes);
  const todayPct = todayPercent(q, today);
  const grid = { gridTemplateColumns: `repeat(${q.days}, minmax(0, 1fr))` };

  return (
    <>
      <div className="qhead">
        <div className="qnav">
          <button
            className="ibtn"
            type="button"
            aria-label="Previous quarter"
            disabled={q.start <= FIRST_QUARTER}
            onClick={() => onChange({ quarter: addQuarters(q.start, -1) })}
          >
            <ChevronLeft />
          </button>
          <div className="qtitle">
            <h1>{q.label}</h1>
            <span>{q.range}</span>
          </div>
          <button
            className="ibtn"
            type="button"
            aria-label="Next quarter"
            disabled={q.start >= LAST_QUARTER}
            onClick={() => onChange({ quarter: addQuarters(q.start, 1) })}
          >
            <ChevronRight />
          </button>
          {todayPct !== undefined && <span className="badge-current">Current quarter</span>}
        </div>
        <div className="qmeta">
          <p className="qcount" aria-live="polite" style={{ margin: 0 }}>
            <strong>{plural(visible.length, 'milestone')}</strong>{' '}
            {hidden ? `· ${hidden} hidden by filters` : 'this quarter'}
          </p>
          <div className="segmented" role="group" aria-label="Group lanes by">
            <span className="segmented-label" aria-hidden="true">
              Lanes
            </span>
            <button
              className="seg"
              type="button"
              aria-pressed={lanes === 'family'}
              onClick={() => onChange({ lanes: 'family' })}
            >
              Family
            </button>
            <button
              className="seg"
              type="button"
              aria-pressed={lanes === 'status'}
              onClick={() => onChange({ lanes: 'status' })}
            >
              Status
            </button>
          </div>
        </div>
      </div>

      {filters}

      <section className="board" aria-label={`Quarter board, ${q.label}`}>
        <div className="board-head">
          <div className="lane-label eyebrow">{lanes === 'family' ? 'Product family' : 'Status reached'}</div>
          <div className="days" style={grid}>
            {q.months.map((m) => (
              <div key={m.label} className="month-head" style={{ gridColumn: m.col }}>
                {m.label}
              </div>
            ))}
            {todayPct !== undefined && (
              <span className="today-tag" style={{ left: `${todayPct}%` }}>
                Today
              </span>
            )}
          </div>
        </div>
        {laneList.map((lane) => {
          const all = open.has(lane.id);
          const shown = all ? lane.items : lane.items.slice(0, LANE_CAP);
          return (
            <div
              className="lane"
              key={lane.id}
              role="group"
              aria-label={`${lane.label}, ${plural(lane.items.length, 'milestone')}`}
            >
              <div className="lane-label">
                <span className="lane-name">{lane.label}</span>
                <span className="lane-count">{plural(lane.items.length, 'milestone')}</span>
              </div>
              <div className="days lane-grid" style={grid}>
                {q.months.map((m) => (
                  <div
                    key={m.label}
                    className="month-line"
                    aria-hidden="true"
                    style={{ left: `${m.left}%` }}
                  />
                ))}
                {todayPct !== undefined && (
                  <div className="today-line" aria-hidden="true" style={{ left: `${todayPct}%` }} />
                )}
                {shown.map((m) => (
                  <Pill
                    key={`${m.item.id}:${m.stage}`}
                    m={m}
                    q={q}
                    selected={m.item.id === selected}
                    onSelect={() => onSelect(m.item.id)}
                  />
                ))}
                {lane.items.length > LANE_CAP && (
                  <button
                    type="button"
                    className="btn lane-more"
                    aria-expanded={all}
                    onClick={() => {
                      const next = new Set(open);
                      if (all) next.delete(lane.id);
                      else next.add(lane.id);
                      setExpanded({ quarter: q.start, lanes: next });
                    }}
                  >
                    {all ? `Show fewer` : `Show all ${lane.items.length} in ${lane.label}`}
                  </button>
                )}
              </div>
            </div>
          );
        })}
        {visible.length === 0 && (
          <div className="board-empty">
            <strong>Nothing matches these filters in {q.label}</strong>
            <span className="muted">Try another quarter, or loosen an exclusion.</span>
            <button className="btn" type="button" onClick={() => onChange({ ...CLEARED, q: '' })}>
              Clear all filters
            </button>
          </div>
        )}
      </section>

      <ul className="legend" aria-label="Legend">
        {LIFECYCLE.filter((s) => s.id !== 'planned').map((s) => (
          <li key={s.id}>
            <span className={`g g-${s.id}`} />
            {s.id === 'retiring' ? 'Retirement' : s.label}
          </li>
        ))}
        <li>
          <span className="dashed-box" />
          Announced, not yet reached
        </li>
        <li className="note">A date known only to the month or quarter covers that whole period.</li>
      </ul>
    </>
  );
}
