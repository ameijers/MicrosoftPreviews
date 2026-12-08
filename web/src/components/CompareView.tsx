// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { useState, type ReactNode } from 'react';
import { addQuarters, trimProductPrefix } from '@radar/shared';
import { byStage, compareQuarters, signed, TILE_LABEL } from '../compare';
import { LIFECYCLE_LABEL } from '../facets';
import { quarterOf, shortDate, type Quarter, type QuarterMilestone } from '../quarter';
import { FIRST_QUARTER, LAST_QUARTER, serializeState, type ViewState } from '../state';
import { CLEARED } from './ActiveFilters';
import { Link } from './common';

/** Rows a milestone group shows before "Show all", and journeys before "Show all". */
const GROUP_CAP = 8;
const JOURNEY_CAP = 12;

const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

const QUARTERS: Quarter[] = [];
for (let q = FIRST_QUARTER; q <= LAST_QUARTER; q = addQuarters(q, 1)) QUARTERS.push(quarterOf(q));

const Arrow = ({ color = 'var(--border-strong)' }: { color?: string }) => (
  <svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true">
    <path
      d="M1 6h13M10 2l4 4-4 4"
      fill="none"
      stroke={color}
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const SwapIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <path
      d="M2.5 5.5h10l-3-3M13.5 10.5h-10l3 3"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const tone = (d: number) => (d > 0 ? 'up' : d < 0 ? 'down' : 'same');

function QuarterPicker({
  label,
  value,
  onPick,
}: {
  label: string;
  value: string;
  onPick: (q: string) => void;
}) {
  return (
    <label className="cmp-pick">
      <span className="eyebrow">{label}</span>
      <select className="sel" value={value} onChange={(e) => onPick(e.target.value)}>
        {QUARTERS.map((q) => (
          <option key={q.start} value={q.start}>
            {q.label}
          </option>
        ))}
      </select>
    </label>
  );
}

interface Props {
  qa: Quarter;
  qb: Quarter;
  a: QuarterMilestone[];
  b: QuarterMilestone[];
  state: ViewState;
  onChange: (patch: Partial<ViewState>) => void;
  filters?: ReactNode;
}

export function CompareView({ qa, qb, a, b, state, onChange, filters }: Props) {
  const cmp = compareQuarters(a, b, qa.start <= qb.start);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (key: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  // An item opens in the Quarter view, in its quarter, with the filters kept.
  const href = (m: QuarterMilestone, q: Quarter) =>
    `/${serializeState({ ...state, quarter: q.start, item: m.item.id })}`;
  const max = Math.max(1, ...cmp.families.map((f) => Math.max(f.a, f.b)));
  const journeys = open.has('journeys') ? cmp.journeys : cmp.journeys.slice(0, JOURNEY_CAP);
  const [early, late] = qa.start <= qb.start ? [qa, qb] : [qb, qa];

  const column = (q: Quarter, list: QuarterMilestone[], side: 'a' | 'b') => (
    <section className="cmp-col" aria-labelledby={`cmp-${side}`}>
      <div className="cmp-col-head">
        <h2 id={`cmp-${side}`}>{q.label}</h2>
        <span className="num">{plural(list.length, 'milestone')}</span>
      </div>
      <div className="cmp-col-body">
        {byStage(list).map((g) => {
          const key = `${side}:${g.stage}`;
          const all = open.has(key);
          return (
            <div key={g.stage} className="cmp-group">
              <h3 className="eyebrow cmp-group-head">
                <span className={`g g-${g.stage}`} />
                {TILE_LABEL[g.stage]}
                <span className="num">{g.items.length.toLocaleString()}</span>
              </h3>
              <ul>
                {(all ? g.items : g.items.slice(0, GROUP_CAP)).map((m) => {
                  const inBoth = cmp.both.has(m.item.id);
                  return (
                    <li key={`${m.item.id}:${m.stage}`}>
                      <Link
                        className={`cmp-item${inBoth ? ' both' : ''}`}
                        href={href(m, q)}
                        data-tip={m.item.title}
                      >
                        <span className="cmp-item-text">
                          <span className="cmp-item-name">
                            {trimProductPrefix(m.item.title, m.item.products[0] ?? '')}
                          </span>
                          <span className="cmp-item-sub">
                            {m.item.productFamily}
                            {m.item.products[0] ? ` · ${m.item.products[0]}` : ''}
                          </span>
                        </span>
                        {inBoth && <span className="tag-both">In both</span>}
                        <span className="cmp-date">{shortDate(m.date)}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
              {g.items.length > GROUP_CAP && (
                <button
                  type="button"
                  className="link-btn cmp-more"
                  aria-expanded={all}
                  onClick={() => toggle(key)}
                >
                  {all ? 'Show fewer' : `Show all ${g.items.length.toLocaleString()}`}
                  <span className="visually-hidden">
                    {' '}
                    {TILE_LABEL[g.stage]?.toLowerCase()} in {q.label}
                  </span>
                </button>
              )}
            </div>
          );
        })}
        {list.length === 0 && (
          <p className="muted cmp-empty">No milestones match your filters in this quarter.</p>
        )}
      </div>
    </section>
  );

  return (
    <>
      <div className="qhead">
        <div className="qtitle">
          <h1>Compare quarters</h1>
          <span>What moved, what slowed down, and which features advanced in both.</span>
        </div>
        <div className="cmp-pickers">
          <QuarterPicker label="Quarter A" value={qa.start} onPick={(q) => onChange({ qa: q })} />
          <button
            className="ibtn"
            type="button"
            aria-label="Swap quarters"
            onClick={() => onChange({ qa: qb.start, qb: qa.start })}
          >
            <SwapIcon />
          </button>
          <QuarterPicker label="Quarter B" value={qb.start} onPick={(q) => onChange({ qb: q })} />
        </div>
      </div>

      {filters}

      <ul className="cmp-tiles" aria-label={`Milestones, ${qa.label} compared with ${qb.label}`}>
        {cmp.tiles.map((t) => {
          const d = t.b - t.a;
          return (
            <li key={t.stage} className="cmp-tile">
              <span className="cmp-tile-label">
                <span className={`g g-${t.stage}`} />
                {TILE_LABEL[t.stage]}
              </span>
              <span className="cmp-tile-nums">
                <span className="cmp-a">
                  <span className="visually-hidden">{qa.label}: </span>
                  {t.a.toLocaleString()}
                </span>
                <Arrow />
                <span className="cmp-b">
                  <span className="visually-hidden">{qb.label}: </span>
                  {t.b.toLocaleString()}
                </span>
                <span className={`delta ${tone(d)}`}>
                  <span className="visually-hidden">change </span>
                  {signed(d)}
                </span>
              </span>
            </li>
          );
        })}
      </ul>

      {cmp.journeys.length > 0 && (
        <section className="cmp-journeys" aria-labelledby="cmp-journeys">
          <h2 id="cmp-journeys">
            Moved forward in both quarters <span className="num">{cmp.journeys.length.toLocaleString()}</span>
          </h2>
          <ul>
            {journeys.map((j) => (
              <li key={j.item.id}>
                <Link className="journey" href={href(j.to, late)} data-tip={j.item.title}>
                  <span className="journey-name">
                    {trimProductPrefix(j.item.title, j.item.products[0] ?? '')}
                  </span>
                  <span className="journey-from">
                    <span className={`g g-${j.from.stage}`} />
                    {LIFECYCLE_LABEL[j.from.stage]} · {early.label}
                  </span>
                  <Arrow color="var(--accent)" />
                  <span className="visually-hidden">to</span>
                  <span className="journey-to">
                    <span className={`g g-${j.to.stage}`} />
                    {LIFECYCLE_LABEL[j.to.stage]} · {late.label}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {cmp.journeys.length > JOURNEY_CAP && (
            <button
              type="button"
              className="link-btn"
              aria-expanded={open.has('journeys')}
              onClick={() => toggle('journeys')}
            >
              {open.has('journeys') ? 'Show fewer' : `Show all ${cmp.journeys.length.toLocaleString()}`}
            </button>
          )}
        </section>
      )}

      <div className="cmp-cols">
        {column(qa, a, 'a')}
        {column(qb, b, 'b')}
      </div>

      {a.length + b.length === 0 && (
        <div className="board-empty">
          <strong>Nothing matches these filters in either quarter</strong>
          <button className="btn" type="button" onClick={() => onChange({ ...CLEARED, q: '' })}>
            Clear all filters
          </button>
        </div>
      )}

      {cmp.families.length > 0 && (
        <section className="cmp-fam" aria-labelledby="cmp-fam">
          <div className="cmp-fam-head">
            <h2 id="cmp-fam">Milestones by product family</h2>
            <span className="cmp-fam-key" aria-hidden="true">
              <span>
                <span className="key-a" />
                {qa.label}
              </span>
              <span>
                <span className="key-b" />
                {qb.label}
              </span>
            </span>
          </div>
          <ul>
            {cmp.families.map((f) => {
              const d = f.b - f.a;
              return (
                <li key={f.family} className="cmp-fam-row">
                  <span className="cmp-fam-name">{f.family}</span>
                  <span className="cmp-fam-bars">
                    <span>
                      <span className="bar-a" style={{ width: `${(f.a / max) * 88}%` }} />
                      <span className="num">
                        <span className="visually-hidden">{qa.label}: </span>
                        {f.a.toLocaleString()}
                      </span>
                    </span>
                    <span>
                      <span className="bar-b" style={{ width: `${(f.b / max) * 88}%` }} />
                      <span className="num">
                        <span className="visually-hidden">{qb.label}: </span>
                        {f.b.toLocaleString()}
                      </span>
                    </span>
                  </span>
                  <span className={`cmp-fam-delta ${tone(d)}`}>
                    <span className="visually-hidden">change </span>
                    {signed(d)}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}
