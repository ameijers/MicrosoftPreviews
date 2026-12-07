// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { NO_PRODUCT, type ProductFamily, type Stage } from '@radar/shared';
import {
  CLOUDS,
  cycle,
  FAMILY_ORDER,
  isEmpty,
  LIFECYCLE,
  REL_TYPES,
  type FacetGroup,
  type Tri,
} from '../facets';
import { filtersOf, sameFilters, type Filters, type SavedView } from '../savedViews';
import type { ViewState } from '../state';
import { BookmarkIcon, CheckIcon, ChevronRight, MinusIcon, XIcon } from './icons';
import { CLEARED } from './ActiveFilters';
import { PanelResizer } from './PanelResizer';

export interface FacetCounts {
  st: Record<string, number>;
  fam: Record<string, number>;
  cl: Record<string, number>;
  /** Per family: product key → count. */
  products: Record<string, [string, number][]>;
  rel: Record<string, number>;
}

interface Props {
  state: ViewState;
  counts: FacetCounts;
  onChange: (patch: Partial<ViewState>) => void;
  views: SavedView[];
  onPickView: (f: Filters) => void;
  onRemoveView: (id: string) => void;
  saving: boolean;
  onSave: (label: string) => void;
  onCancelSave: () => void;
  /** Statuses that can't occur in this view (shown anyway while they're set). */
  hideStages?: Stage[];
  /** A sentence added to the hint, e.g. what the counts cover. */
  note?: string;
  /** View-specific controls shown above the saved views (Relations 3D: fly to, neighbourhood). */
  top?: ReactNode;
}

const actionWord = (v: Tri | undefined) => (v === undefined ? 'include' : v === 1 ? 'exclude' : 'clear');
const stateWord = (v: Tri | undefined) => (v === 1 ? ', included' : v === -1 ? ', excluded' : '');

/** One three-state facet: click to include, again to exclude, a third time to clear. */
function FacetRow({
  label,
  value,
  count,
  glyph,
  onToggle,
}: {
  label: string;
  value: Tri | undefined;
  count: number;
  glyph?: string;
  onToggle: () => void;
}) {
  return (
    <button
      className={`row${count === 0 && value === undefined ? ' row-zero' : ''}`}
      type="button"
      onClick={onToggle}
      aria-label={`${label}${stateWord(value)}, ${count}. Activate to ${actionWord(value)}`}
    >
      <span className={`cb ${value === 1 ? 'cb-in' : value === -1 ? 'cb-ex' : ''}`}>
        {value === 1 && <CheckIcon />}
        {value === -1 && <MinusIcon />}
      </span>
      {glyph && <span className={`g g-${glyph}`} />}
      <span className={`label ${value === -1 ? 'lbl-ex' : ''}`}>{label}</span>
      <span className="num">{count}</span>
    </button>
  );
}

function Group({
  title,
  group,
  onReset,
  children,
}: {
  title: string;
  group: FacetGroup;
  onReset: () => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <div className="rail-head">
        <h2 className="eyebrow" id={id}>
          {title}
        </h2>
        {!isEmpty(group) && (
          <button type="button" className="link-btn" onClick={onReset} aria-label={`Reset ${title}`}>
            Reset
          </button>
        )}
      </div>
      {children}
    </section>
  );
}

const productLabel = (key: string) => {
  const p = key.slice(key.indexOf('::') + 2);
  return p === NO_PRODUCT ? 'General (no product)' : p;
};

/** A family row with its products underneath, opened with the expander. */
function FamilyFacet({
  family,
  group,
  count,
  products,
  onToggle,
}: {
  family: ProductFamily;
  group: FacetGroup;
  count: number;
  products: [string, number][];
  onToggle: (value: string) => void;
}) {
  const [open, setOpen] = useState(() => products.some(([k]) => group[k] !== undefined));
  const [find, setFind] = useState('');
  const listId = useId();
  const shown = find
    ? products.filter(([k]) => productLabel(k).toLowerCase().includes(find.toLowerCase()))
    : products;
  return (
    <>
      <div className="facet-family">
        <button
          type="button"
          className="expander"
          aria-expanded={open}
          aria-controls={listId}
          aria-label={`${open ? 'Hide' : 'Show'} ${family} products`}
          onClick={() => setOpen((o) => !o)}
          disabled={products.length === 0}
        >
          <ChevronRight size={12} />
        </button>
        <FacetRow label={family} value={group[family]} count={count} onToggle={() => onToggle(family)} />
      </div>
      {open && (
        <div id={listId}>
          {products.length > 8 && (
            <input
              className="facet-filter"
              type="search"
              placeholder={`Find a ${family} product`}
              aria-label={`Find a ${family} product`}
              value={find}
              onChange={(e) => setFind(e.target.value)}
            />
          )}
          <ul className="facet-products" aria-label={`${family} products`}>
            {shown.map(([key, n]) => (
              <li key={key}>
                <FacetRow
                  label={productLabel(key)}
                  value={group[key]}
                  count={n}
                  onToggle={() => onToggle(key)}
                />
              </li>
            ))}
            {shown.length === 0 && <li className="num">No product matches.</li>}
          </ul>
        </div>
      )}
    </>
  );
}

function SaveForm({ onSave, onCancel }: { onSave: (label: string) => void; onCancel: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  useEffect(() => ref.current?.focus(), []);
  return (
    <form
      className="save-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(name);
      }}
    >
      <label className="visually-hidden" htmlFor="save-view-name">
        Name for this view
      </label>
      <input
        id="save-view-name"
        ref={ref}
        value={name}
        maxLength={60}
        placeholder="Name this view"
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && onCancel()}
      />
      <button className="btn" type="submit" disabled={!name.trim()}>
        Save
      </button>
      <button className="ibtn" type="button" aria-label="Cancel saving" onClick={onCancel}>
        <XIcon />
      </button>
    </form>
  );
}

export function FilterRail({
  state,
  counts,
  onChange,
  views,
  onPickView,
  onRemoveView,
  saving,
  onSave,
  onCancelSave,
  hideStages = [],
  note,
  top,
}: Props) {
  const current: Filters = filtersOf(state);
  const applied =
    Object.keys(state.st).length +
    Object.keys(state.fam).length +
    Object.keys(state.rel).length +
    Object.keys(state.cl).length +
    (state.ms ? 1 : 0) +
    state.hide.length +
    state.src.length +
    (state.q ? 1 : 0);
  // On narrow screens the rail folds behind a button so the board isn't pushed far down.
  const [open, setOpen] = useState(false);
  return (
    <aside className={`rail${open || saving ? ' open' : ''}`} aria-label="Filters">
      <PanelResizer panel="rail" />
      <button
        type="button"
        className="btn rail-toggle"
        aria-expanded={open || saving}
        aria-controls="rail-body"
        onClick={() => setOpen((o) => !o)}
      >
        Filters{applied ? ` (${applied} applied)` : ''}
      </button>
      <div className="rail-body" id="rail-body">
        {top}
        {applied > 0 && (
          <div className="rail-reset">
            <button type="button" className="link-btn" onClick={() => onChange(CLEARED)}>
              Reset all filters{state.q ? ' and search' : ''}
            </button>
          </div>
        )}
        <section aria-labelledby="saved-views-h">
          <h2 className="eyebrow" id="saved-views-h" style={{ padding: '0 8px 6px' }}>
            Saved views
          </h2>
          {views.map((v) => (
            <div className="saved-row" key={v.id}>
              <button
                className="row"
                type="button"
                aria-pressed={sameFilters(v.filters, current)}
                onClick={() => onPickView(v.filters)}
              >
                <span style={{ color: 'var(--faint)', display: 'flex' }}>
                  <BookmarkIcon />
                </span>
                <span className="label">{v.label}</span>
              </button>
              {!v.preset && (
                <button
                  type="button"
                  className="chipx"
                  aria-label={`Delete saved view ${v.label}`}
                  onClick={() => onRemoveView(v.id)}
                >
                  <XIcon />
                </button>
              )}
            </div>
          ))}
          {saving && <SaveForm onSave={onSave} onCancel={onCancelSave} />}
        </section>

        <Group title="Lifecycle status" group={state.st} onReset={() => onChange({ st: {} })}>
          {LIFECYCLE.filter((s) => !hideStages.includes(s.id) || state.st[s.id] !== undefined).map((s) => (
            <FacetRow
              key={s.id}
              label={s.label}
              glyph={s.id}
              value={state.st[s.id]}
              count={counts.st[s.id] ?? 0}
              onToggle={() => onChange({ st: cycle(state.st, s.id) })}
            />
          ))}
        </Group>

        <Group title="Product family" group={state.fam} onReset={() => onChange({ fam: {} })}>
          {FAMILY_ORDER.map((f) => (
            <FamilyFacet
              key={f}
              family={f}
              group={state.fam}
              count={counts.fam[f] ?? 0}
              products={counts.products[f] ?? []}
              onToggle={(v) => onChange({ fam: cycle(state.fam, v) })}
            />
          ))}
        </Group>

        <Group title="Cloud" group={state.cl} onReset={() => onChange({ cl: {} })}>
          {CLOUDS.map((c) => (
            <FacetRow
              key={c.id}
              label={c.label}
              value={state.cl[c.id]}
              count={counts.cl[c.id] ?? 0}
              onToggle={() => onChange({ cl: cycle(state.cl, c.id) })}
            />
          ))}
          <p className="rail-note">Only the Microsoft 365 roadmap says which clouds a feature is in.</p>
        </Group>

        <Group title="Related content" group={state.rel} onReset={() => onChange({ rel: {} })}>
          {REL_TYPES.map((t) => (
            <FacetRow
              key={t.id}
              label={t.label}
              value={state.rel[t.id]}
              count={counts.rel[t.id] ?? 0}
              onToggle={() => onChange({ rel: cycle(state.rel, t.id) })}
            />
          ))}
        </Group>

        <button
          className="row"
          type="button"
          aria-pressed={state.ms}
          onClick={() => onChange({ ms: !state.ms })}
        >
          <span className="label">Microsoft sources only</span>
          <span className="switch" />
        </button>

        <p className="rail-hint">
          Click a filter once to <strong className="inc">include</strong> it, again to{' '}
          <strong className="exc">exclude</strong> it, a third time to clear.{note ? ` ${note}` : ''}
        </p>
      </div>
    </aside>
  );
}
