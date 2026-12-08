// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { quarterStart, SOURCES, trimProductPrefix, type ItemSummary } from '@radar/shared';
import { cycle, famDepth, famKeyLabel, setValue, STAGE_TIP } from '../facets';
import { datesOf } from '../report';
import { productChoices, type SimpleEntry, type SimpleSection } from '../simple';
import { serializeState, type ViewState } from '../state';
import { chipsOf, CLEARED } from './ActiveFilters';
import { ThemeButton } from './AppBar';
import { Link } from './common';
import { ExportMenu, type ExportFormat } from './ExportMenu';
import { ExternalIcon, LogoIcon, SearchIcon, XIcon } from './icons';
import { ModeSwitch } from './ModeSwitch';

const FIRST = 8;

function Entry({ e, state }: { e: SimpleEntry; state: ViewState }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const product = e.item.products[0] ?? e.item.productFamily;
  const name = trimProductPrefix(e.item.title, product);
  const full = `/${serializeState({ ...state, item: e.item.id, quarter: quarterStart(e.milestone.date.value) })}`;
  const url = /^https:\/\//i.test(e.item.sourceUrl) ? e.item.sourceUrl : undefined;
  return (
    <li className={`s-entry${open ? ' open' : ''}`}>
      <button
        type="button"
        className="s-head"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        <span className="s-product">{product}</span>
        <span className="s-name">{name}</span>
        <span className="s-sentence">{e.sentence}</span>
      </button>
      {open && (
        <div className="s-more" id={id}>
          <p>{e.item.title}</p>
          {STAGE_TIP[e.item.stage] && (
            <p className="s-status">Status now: {STAGE_TIP[e.item.stage]!.split(': ').slice(1).join(': ')}</p>
          )}
          {datesOf(e.item.dates) && <p className="s-dates">Dates: {datesOf(e.item.dates)}</p>}
          <p className="s-links">
            {url && (
              <a href={url} target="_blank" rel="noopener noreferrer">
                Read it at {SOURCES[e.item.source].label} <ExternalIcon />
                <span className="visually-hidden"> (opens in a new tab)</span>
              </a>
            )}
            <Link href={full}>See it in the full view</Link>
          </p>
        </div>
      )}
    </li>
  );
}

function Section({ s, state }: { s: SimpleSection; state: ViewState }) {
  const [all, setAll] = useState(false);
  const titleId = useId();
  const shown = all ? s.entries : s.entries.slice(0, FIRST);
  return (
    <section className={`s-section s-${s.id}`} aria-labelledby={titleId}>
      <h2 id={titleId}>
        {s.title} <span className="s-count">{s.entries.length}</span>
      </h2>
      <p className="s-hint">{s.hint}</p>
      {s.entries.length === 0 ? (
        <p className="s-empty">Nothing here for the products you picked.</p>
      ) : (
        <ul>
          {shown.map((e) => (
            <Entry key={e.item.id} e={e} state={state} />
          ))}
        </ul>
      )}
      {s.entries.length > FIRST && (
        <button type="button" className="btn s-all" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${s.entries.length}`}
        </button>
      )}
    </section>
  );
}

/** "My products": chips for the included products, and a box to add one. */
function MyProducts({
  state,
  choices,
  onChange,
}: {
  state: ViewState;
  choices: [string, string, number][];
  onChange: (patch: Partial<ViewState>) => void;
}) {
  const [find, setFind] = useState('');
  const box = useRef<HTMLInputElement>(null);
  const picked = Object.entries(state.fam)
    .filter(([, t]) => t === 1)
    .map(([k]) => k);
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length
    ? choices
        .filter(
          ([k, label]) =>
            !picked.includes(k) && words.every((w) => `${label} ${k}`.toLowerCase().includes(w)),
        )
        .slice(0, 8)
    : [];
  // Everything else the full view may have set, so nothing filters out of sight.
  const others = chipsOf(state).filter((c) => c.group !== 'Search' && !(c.group === 'Family' && c.inc));
  return (
    <div className="s-products">
      <div className="s-products-row">
        <span className="s-label" id="my-products">
          My products
        </span>
        <ul className="s-chips" aria-labelledby="my-products">
          {picked.length === 0 && <li className="s-none">All products</li>}
          {picked.map((k) => (
            <li key={k}>
              <span className="s-chip">
                {famDepth(k) === 0 ? `${k} (all)` : famKeyLabel(k)}
                <button
                  type="button"
                  aria-label={`Remove ${famKeyLabel(k)}`}
                  onClick={() => onChange({ fam: setValue(state.fam, k, 0) })}
                >
                  <XIcon />
                </button>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="s-add">
        <input
          ref={box}
          type="search"
          className="s-add-input"
          placeholder="Add a product, such as Teams or Teams calling…"
          aria-label="Add a product"
          value={find}
          onChange={(e) => setFind(e.target.value)}
        />
        {words.length > 0 && (
          <ul className="s-hits" aria-label="Products to add">
            {hits.map(([k, label, n]) => (
              <li key={k}>
                <button
                  type="button"
                  onClick={() => {
                    onChange({ fam: cycle(setValue(state.fam, k, 0), k) });
                    setFind('');
                    box.current?.focus();
                  }}
                >
                  <span>{label}</span>
                  <span className="s-hit-n">{n} features</span>
                </button>
              </li>
            ))}
            {hits.length === 0 && <li className="s-none">No product matches.</li>}
          </ul>
        )}
      </div>
      {others.length > 0 && (
        <p className="s-others">
          Also filtered from the full view: {others.map((c) => `${c.group} ${c.text}`).join(', ')}.{' '}
          <button
            type="button"
            className="link-btn"
            onClick={() =>
              onChange({
                ...CLEARED,
                fam: Object.fromEntries(picked.map((k) => [k, 1 as const])),
                q: state.q,
              })
            }
          >
            Clear these
          </button>
        </p>
      )}
    </div>
  );
}

interface Props {
  sections: SimpleSection[] | undefined;
  allItems: ItemSummary[];
  state: ViewState;
  search: string;
  query: string;
  onQuery: (q: string) => void;
  onChange: (patch: Partial<ViewState>) => void;
  onExport: (f: ExportFormat) => void;
  exportCount: number;
  error?: string;
}

export function SimpleView({
  sections,
  allItems,
  state,
  search,
  query,
  onQuery,
  onChange,
  onExport,
  exportCount,
  error,
}: Props) {
  const choices = useMemo(() => productChoices(allItems), [allItems]);
  useEffect(() => {
    document.title = 'Preview Radar (simple)';
    return () => {
      document.title = 'Preview Radar';
    };
  }, []);
  return (
    <div className="app simple">
      <a href="#main" className="skip-link">
        Skip to the lists
      </a>
      <header className="s-bar">
        <Link className="brand" href={`/simple`}>
          <LogoIcon />
          <span className="brand-name">Preview Radar</span>
        </Link>
        <ModeSwitch simple search={search} />
        <label className="searchbox s-search">
          <SearchIcon />
          <span className="visually-hidden">Search features</span>
          <input
            type="search"
            placeholder="Search…"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
          />
        </label>
        <ExportMenu count={exportCount} onExport={onExport} />
        <ThemeButton />
      </header>
      <main className="s-main" id="main" tabIndex={-1}>
        <h1>What&apos;s changing in Microsoft products</h1>
        <p className="s-intro">
          From public Microsoft sources, read every 6 hours. Pick your products to see only what matters to
          you.
        </p>
        <MyProducts state={state} choices={choices} onChange={onChange} />
        {error && <p role="alert">Could not load features ({error}).</p>}
        {!sections && !error && (
          <p className="muted" aria-live="polite">
            Loading…
          </p>
        )}
        {sections?.map((s) => (
          <Section key={s.id} s={s} state={state} />
        ))}
      </main>
      <footer className="app-footer">
        <p>
          Data from public Microsoft sources, refreshed every 6 hours. Dates are as precise as the source
          gives them. Not affiliated with Microsoft.
        </p>
      </footer>
    </div>
  );
}
