// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { Fragment, useState, type ReactNode } from 'react';
import { addQuarters, trimProductPrefix } from '@radar/shared';
import { LIFECYCLE, LIFECYCLE_LABEL, STAGE_TIP } from '../facets';
import {
  laneColumns,
  lanesOf,
  shortDate,
  STAGE_SHORT,
  todayIndex,
  todayPercent,
  type Quarter,
  type QuarterMilestone,
} from '../quarter';
import { FIRST_QUARTER, LAST_QUARTER, type Lanes, type ViewState } from '../state';
import { CLEARED } from './ActiveFilters';
import { ChevronLeft, ChevronRight } from './icons';

export type Density = 'comfortable' | 'compact';
const DENSITY_KEY = 'radar.quarter.density';
/** How many milestones each month of a lane shows before "+N more". */
const CAP: Record<Density, number> = { comfortable: 4, compact: 8 };

function storedDensity(): Density {
  try {
    return localStorage.getItem(DENSITY_KEY) === 'compact' ? 'compact' : 'comfortable';
  } catch {
    return 'comfortable';
  }
}

const MONTH_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
/** "Nov 2026" → "November 2026", for the "more" buttons. */
const longMonth = (label: string) => {
  const i = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].indexOf(
    label.slice(0, 3),
  );
  return i < 0 ? label : `${MONTH_LONG[i]}${label.slice(3)}`;
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function Pill({ m, selected, onSelect }: { m: QuarterMilestone; selected: boolean; onSelect: () => void }) {
  const name = trimProductPrefix(m.item.title, m.item.products[0] ?? '');
  const stage = LIFECYCLE_LABEL[m.stage] ?? m.stage;
  return (
    <button
      type="button"
      className={`pill${m.planned ? ' planned' : ''}`}
      aria-pressed={selected}
      aria-label={`${m.item.title}, ${stage}${m.planned ? ', planned for ' : ', '}${m.date.label}`}
      data-tip={m.item.title}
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

/** One month (or the quarter-wide row) of a lane: its first milestones, then "+N more in …". */
function Bucket({
  items,
  where,
  cap,
  open,
  onToggle,
  selected,
  onSelect,
  today,
}: {
  items: QuarterMilestone[];
  /** "November 2026", "Q4 2026". */
  where: string;
  cap: number;
  open: boolean;
  onToggle: () => void;
  selected?: string;
  onSelect: (id: string) => void;
  /** Today, when it falls in this month: a line between what happened and what's coming. */
  today?: string;
}) {
  // The selected milestone stays in view even when it's past the first few.
  const pick = items.findIndex((m) => m.item.id === selected);
  const limit = open ? items.length : Math.max(cap, pick + 1);
  const shown = items.slice(0, limit);
  const at = today !== undefined ? todayIndex(items, today) : -1;
  return (
    <>
      {shown.map((m, i) => (
        <Fragment key={`${m.item.id}:${m.stage}`}>
          {i === at && at > 0 && <TodayRule />}
          <Pill m={m} selected={m.item.id === selected} onSelect={() => onSelect(m.item.id)} />
        </Fragment>
      ))}
      {at >= shown.length && at > 0 && open && <TodayRule />}
      {(open || items.length > limit) && (
        <button type="button" className="btn lane-more" aria-expanded={open} onClick={onToggle}>
          {open ? 'Show fewer' : `+${items.length - limit} more in ${where}`}
        </button>
      )}
    </>
  );
}

function TodayRule() {
  return (
    <div className="today-rule" role="separator" aria-label="Today">
      <span>Today</span>
    </div>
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
  const toggle = (key: string) => {
    const next = new Set(open);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setExpanded({ quarter: q.start, lanes: next });
  };
  const [density, setDensityState] = useState<Density>(storedDensity);
  const setDensity = (d: Density) => {
    setDensityState(d);
    try {
      localStorage.setItem(DENSITY_KEY, d);
    } catch {
      // Private mode: the choice lasts for this page only.
    }
  };
  const cap = CAP[density];
  const laneList = lanesOf(visible, lanes);
  const inQuarter = todayPercent(q, today) !== undefined;
  // The month column today falls in, if it's this quarter.
  const todayMonth = inQuarter ? Number(today.slice(5, 7)) - Number(q.start.slice(5, 7)) : -1;

  return (
    <>
      <div className="qhead">
        <div className="qnav">
          <button
            className="ibtn"
            type="button"
            aria-label="Previous quarter"
            data-tip="Previous quarter"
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
            data-tip="Next quarter"
            disabled={q.start >= LAST_QUARTER}
            onClick={() => onChange({ quarter: addQuarters(q.start, 1) })}
          >
            <ChevronRight />
          </button>
          {inQuarter && (
            <span className="badge-current" data-tip="Today falls in this quarter.">
              Current quarter
            </span>
          )}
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
              data-tip="One row per product family: Microsoft 365, Azure, Windows and so on."
              onClick={() => onChange({ lanes: 'family' })}
            >
              Family
            </button>
            <button
              className="seg"
              type="button"
              aria-pressed={lanes === 'status'}
              data-tip="One row per status: what reaches preview, what is released, what retires."
              onClick={() => onChange({ lanes: 'status' })}
            >
              Status
            </button>
          </div>
          <div className="segmented" role="group" aria-label="Text size">
            <span className="segmented-label" aria-hidden="true">
              Text
            </span>
            <button
              className="seg"
              type="button"
              aria-pressed={density === 'comfortable'}
              data-tip="Larger text and full names; fewer features per month before '+ more'."
              onClick={() => setDensity('comfortable')}
            >
              Comfortable
            </button>
            <button
              className="seg"
              type="button"
              aria-pressed={density === 'compact'}
              data-tip="Smaller text, so more features fit on the screen."
              onClick={() => setDensity('compact')}
            >
              Compact
            </button>
          </div>
        </div>
      </div>

      {filters}

      <section className={`board board-${density}`} aria-label={`Quarter board, ${q.label}`}>
        <div className="board-head">
          <div className="lane-label eyebrow">{lanes === 'family' ? 'Product family' : 'Status reached'}</div>
          <div className="months">
            {q.months.map((m, i) => (
              <div key={m.label} className="month-head">
                {m.label}
                {i === todayMonth && <span className="today-tag">Today</span>}
              </div>
            ))}
          </div>
        </div>
        {laneList.map((lane) => {
          const cols = laneColumns(lane.items, q);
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
              <div className="lane-body">
                {cols.across.length > 0 && (
                  <div className="lane-across">
                    <span
                      className="across-label"
                      data-tip={`The source gives only the quarter, half year or year, not the month. These can land any time in ${q.label}.`}
                    >
                      Sometime in {q.label}
                    </span>
                    <div className="across-list">
                      <Bucket
                        items={cols.across}
                        where={q.label}
                        cap={cap}
                        open={open.has(`${lane.id}:q`)}
                        onToggle={() => toggle(`${lane.id}:q`)}
                        onSelect={onSelect}
                        {...(selected ? { selected } : {})}
                      />
                    </div>
                  </div>
                )}
                <div className="months">
                  {cols.months.map((list, i) => (
                    <div
                      key={q.months[i]!.label}
                      className={`month-col${i === todayMonth ? ' month-now' : ''}`}
                      aria-label={`${lane.label}, ${longMonth(q.months[i]!.label)}: ${plural(list.length, 'milestone')}`}
                      role="group"
                    >
                      <Bucket
                        items={list}
                        where={longMonth(q.months[i]!.label).replace(/ \d{4}$/, '')}
                        cap={cap}
                        open={open.has(`${lane.id}:${i}`)}
                        onToggle={() => toggle(`${lane.id}:${i}`)}
                        onSelect={onSelect}
                        {...(selected ? { selected } : {})}
                        {...(i === todayMonth ? { today } : {})}
                      />
                    </div>
                  ))}
                </div>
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
          <li key={s.id} data-tip={STAGE_TIP[s.id]}>
            <span className={`g g-${s.id}`} />
            {s.id === 'retiring' ? 'Retirement' : s.label}
          </li>
        ))}
        <li data-tip="A dashed outline means Microsoft has announced the date, but it has not happened yet.">
          <span className="dashed-box" />
          Announced, not yet reached
        </li>
        <li className="note">A date known only to the month or quarter covers that whole period.</li>
      </ul>
    </>
  );
}
