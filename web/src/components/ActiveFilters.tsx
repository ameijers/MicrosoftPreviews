// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { NO_PRODUCT } from '@radar/shared';
import { CLOUD_LABEL, LIFECYCLE_LABEL, REL_TYPES, setValue, type FacetGroup, type Tri } from '../facets';
import { noFilters, type ViewState } from '../state';
import { CheckIcon, CloseIcon, MinusIcon } from './icons';

interface Chip {
  key: string;
  group: string;
  text: string;
  inc: boolean;
  remove: Partial<ViewState>;
  aria: string;
}

const REL_LABEL = Object.fromEntries(REL_TYPES.map((t) => [t.id, t.label]));

const famLabel = (v: string) => {
  const i = v.indexOf('::');
  if (i === -1) return v;
  const p = v.slice(i + 2);
  return p === NO_PRODUCT ? `${v.slice(0, i)} (general)` : p;
};

/** Every applied filter as a removable chip (design/DESIGN.md §2.4). */
export function chipsOf(s: ViewState): Chip[] {
  const chips: Chip[] = [];
  // The search narrows everything, the rail included, so it shows (and clears) like a filter.
  if (s.q)
    chips.push({
      key: 'q',
      group: 'Search',
      text: `“${s.q}”`,
      inc: true,
      remove: { q: '' },
      aria: `Clear search ${s.q}`,
    });
  const groups: [keyof Pick<ViewState, 'st' | 'fam' | 'rel' | 'cl'>, string, (v: string) => string][] = [
    ['st', 'Status', (v) => LIFECYCLE_LABEL[v as keyof typeof LIFECYCLE_LABEL] ?? v],
    ['fam', 'Family', famLabel],
    ['cl', 'Cloud', (v) => CLOUD_LABEL[v] ?? v],
    ['rel', 'Content', (v) => REL_LABEL[v] ?? v],
  ];
  for (const [name, group, label] of groups) {
    const g: FacetGroup = s[name];
    for (const [v, t] of Object.entries(g) as [string, Tri][]) {
      const text = `${t === 1 ? '' : 'not '}${label(v)}`;
      chips.push({
        key: `${name}:${v}`,
        group,
        text,
        inc: t === 1,
        remove: { [name]: setValue(g, v, 0) },
        aria: `Remove filter ${group} ${text}`,
      });
    }
  }
  if (s.ms)
    chips.push({
      key: 'ms',
      group: 'Sources',
      text: 'Microsoft only',
      inc: true,
      remove: { ms: false },
      aria: 'Remove filter Microsoft sources only',
    });
  for (const h of s.hide)
    chips.push({
      key: `hide:${h}`,
      group: 'Hidden',
      text: h,
      inc: false,
      remove: { hide: s.hide.filter((x) => x !== h) },
      aria: `Show ${h} again`,
    });
  for (const id of s.src)
    chips.push({
      key: `src:${id}`,
      group: 'Source',
      text: id,
      inc: true,
      remove: { src: s.src.filter((x) => x !== id) },
      aria: `Remove filter Source ${id}`,
    });
  return chips;
}

export const CLEARED: Partial<ViewState> = {
  st: {},
  fam: {},
  rel: {},
  cl: {},
  ms: false,
  hide: [],
  src: [],
  q: '',
};

export function ActiveFilters({
  state,
  onChange,
}: {
  state: ViewState;
  onChange: (patch: Partial<ViewState>) => void;
}) {
  const chips = chipsOf(state);
  if (noFilters(state))
    return (
      <p className="filterbar filterbar-none" aria-live="polite">
        No filters applied: showing every product and source.
      </p>
    );
  return (
    <ul className="filterbar" aria-label="Active filters">
      {chips.map((c) => (
        <li key={c.key} className={`chip ${c.inc ? 'chip-in' : 'chip-ex'}`}>
          <span style={{ color: c.inc ? 'var(--accent)' : 'var(--exclude)', display: 'flex' }}>
            {c.inc ? <CheckIcon /> : <MinusIcon />}
          </span>
          <span className="chip-group">{c.group}</span>
          <span>{c.text}</span>
          <button type="button" className="chipx" aria-label={c.aria} onClick={() => onChange(c.remove)}>
            <CloseIcon />
          </button>
        </li>
      ))}
      <li>
        <button type="button" className="link-btn" onClick={() => onChange(CLEARED)}>
          Clear all
        </button>
      </li>
    </ul>
  );
}
