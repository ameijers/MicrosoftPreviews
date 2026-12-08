// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { useMemo, useState, type ReactNode } from 'react';
import { trimProductPrefix, type ItemSummary, type Stage, type Topic } from '@radar/shared';
import { LIFECYCLE_LABEL } from '../facets';
import { useTopics } from '../meaning';
import { usePersistentState } from '../persist';
import { serializeState, type ViewState } from '../state';
import { axisPct, QUARTER_COUNT, rowOf, YEARS, type TimelineRow } from '../timeline';
import {
  sortTopics,
  topicMatches,
  topicStats,
  WINDOW_DAYS,
  type TopicSort,
  type TopicStats,
} from '../topics';
import { Link } from './common';
import { ChevronRight } from './icons';
import { describe, Track } from './TimelineView';

const SORTS: { v: TopicSort; label: string }[] = [
  { v: 'active', label: 'Most active' },
  { v: 'size', label: 'Largest' },
  { v: 'name', label: 'A–Z' },
];
const isSort = (v: unknown): v is TopicSort => SORTS.some((s) => s.v === v);
/** Cards shown at first, and how many more each "Show more" adds. */
const PAGE = 48;
/** The status bar's order, left to right. */
const BAR: Stage[] = ['planned', 'private-preview', 'public-preview', 'rolling-out', 'ga', 'retiring'];

const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

function stagesText(s: TopicStats): string {
  return BAR.filter((st) => s.stages[st])
    .map((st) => `${s.stages[st]} ${(LIFECYCLE_LABEL[st] ?? st).toLowerCase()}`)
    .join(', ');
}

function activityText(s: TopicStats): string {
  const parts = [
    s.recent ? `${plural(s.recent, 'milestone')} in the last ${WINDOW_DAYS} days` : '',
    s.upcoming ? `${s.upcoming} coming in the next ${WINDOW_DAYS}` : '',
    s.fresh ? `${s.fresh} new` : '',
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : `Quiet: nothing in the ${WINDOW_DAYS} days either side of today`;
}

/** Members by status, as a stacked bar (the text says the same for screen readers). */
function StageBar({ s }: { s: TopicStats }) {
  const total = s.items.length || 1;
  return (
    <span className="topic-bar" role="img" aria-label={`Status: ${stagesText(s)}`}>
      {BAR.filter((st) => s.stages[st]).map((st) => (
        <span key={st} className={`st-${st}`} style={{ width: `${(s.stages[st]! / total) * 100}%` }} />
      ))}
    </span>
  );
}

/** Milestones per quarter, 2024–2028, with today marked. */
function Spark({ s, today }: { s: TopicStats; today: string }) {
  const max = Math.max(1, ...s.perQuarter);
  const now = axisPct(today);
  return (
    <span className="topic-spark" aria-hidden="true">
      {s.perQuarter.map((n, i) => (
        <span
          key={i}
          style={{ height: `${Math.max(n ? 12 : 4, (n / max) * 100)}%` }}
          className={n ? '' : 'empty'}
        />
      ))}
      <span className="topic-spark-today" style={{ left: `${now}%` }} />
    </span>
  );
}

function familiesText(s: TopicStats, max = 2): string {
  const names = s.families.slice(0, max).map((f) => f.family);
  const more = s.families.length - names.length;
  return more > 0 ? `${names.join(', ')} +${more}` : names.join(', ');
}

function TopicCard({ s, href, today }: { s: TopicStats; href: string; today: string }) {
  const cross = s.families.length > 1;
  return (
    <Link className="topic-card" href={href}>
      <span className="topic-card-head">
        <span className="topic-name">{s.topic.label}</span>
        <ChevronRight />
      </span>
      <span className="topic-meta">
        {plural(s.items.length, 'feature')} · {familiesText(s)}
        {cross && <span className="badge-cross">Across families</span>}
      </span>
      <StageBar s={s} />
      <span className={`topic-activity${s.active ? '' : ' quiet'}`}>{activityText(s)}</span>
      <Spark s={s} today={today} />
    </Link>
  );
}

interface Props {
  /** Features that pass the filters. */
  items: ItemSummary[];
  state: ViewState;
  today: string;
  onSelect: (id: string) => void;
  filters: ReactNode;
}

export function TopicsView({ items, state, today, onSelect, filters }: Props) {
  const data = useTopics();
  const [sort, setSort] = usePersistentState<TopicSort>('radar.topics.sort', 'active', isSort);
  const [crossOnly, setCrossOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const stats = useMemo(
    () => (data?.topics ?? []).map((t) => topicStats(t, byId, today)).filter((s) => s.items.length >= 2),
    [data, byId, today],
  );
  const open = state.topic ? (data?.topics ?? []).find((t) => t.id === state.topic) : undefined;
  const hrefOf = (t: Topic) => `/topics${serializeState({ ...state, item: undefined, topic: t.id })}`;

  if (data === undefined)
    return (
      <p className="muted" aria-live="polite">
        Loading topics…
      </p>
    );
  if (data === null || !data.available)
    return (
      <div className="placeholder">
        <h1 className="display">Topics</h1>
        <p className="muted">
          Topics are built after the features have been read and compared, which happens with each refresh.
          They aren&apos;t available yet.
        </p>
      </div>
    );

  if (open) {
    const s = topicStats(open, byId, today);
    return (
      <TopicPage
        s={s}
        hidden={open.members.length - s.items.length}
        state={state}
        today={today}
        onSelect={onSelect}
        filters={filters}
      />
    );
  }

  const list = sortTopics(
    stats.filter((s) => (!crossOnly || s.families.length > 1) && topicMatches(s, query)),
    sort,
  );
  return (
    <div className="topics">
      <div className="topics-head">
        <div>
          <h1 className="display">Topics</h1>
          <p className="muted">
            {plural(list.length, 'topic')}: features that read alike, grouped automatically after each
            refresh. Your filters apply.
          </p>
        </div>
        <div className="topics-controls">
          <input
            type="search"
            className="topics-find"
            placeholder="Find a topic…"
            aria-label="Find a topic"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(PAGE);
            }}
          />
          <div className="segmented" role="group" aria-label="Sort topics">
            {SORTS.map((s) => (
              <button
                key={s.v}
                type="button"
                className="seg"
                aria-pressed={sort === s.v}
                onClick={() => setSort(s.v)}
              >
                {s.label}
              </button>
            ))}
          </div>
          <label className="rel-check">
            <input type="checkbox" checked={crossOnly} onChange={(e) => setCrossOnly(e.target.checked)} />
            Only topics across families
          </label>
        </div>
      </div>
      {filters}
      {list.length === 0 ? (
        <p className="muted">No topic matches. Loosen the filters or the search.</p>
      ) : (
        <ul className="topic-grid" aria-label="Topics">
          {list.slice(0, limit).map((s) => (
            <li key={s.topic.id}>
              <TopicCard s={s} href={hrefOf(s.topic)} today={today} />
            </li>
          ))}
        </ul>
      )}
      {list.length > limit && (
        <button type="button" className="btn topics-more" onClick={() => setLimit((l) => l + PAGE)}>
          Show {Math.min(PAGE, list.length - limit)} more of {list.length.toLocaleString()}
        </button>
      )}
      <p className="muted topics-how">
        How topics are made: a language model in the radar turns every feature&apos;s title, products and
        summary into a fingerprint of its meaning. Features whose fingerprints are close are linked, and
        tightly linked groups become topics, named after the products and words they share. A topic can span
        several families: those are marked &ldquo;Across families&rdquo;.
      </p>
    </div>
  );
}

function TopicPage({
  s,
  hidden,
  state,
  today,
  onSelect,
  filters,
}: {
  s: TopicStats;
  hidden: number;
  state: ViewState;
  today: string;
  onSelect: (id: string) => void;
  filters: ReactNode;
}) {
  // Rows in date order: what happened first at the top.
  const rows = s.items
    .map((i) => rowOf(i, today))
    .filter((r): r is TimelineRow => Boolean(r))
    .sort((a, b) => a.first.localeCompare(b.first) || a.item.title.localeCompare(b.item.title));
  const undated = s.items.filter((i) => !rows.some((r) => r.item.id === i.id));
  const now = axisPct(today);
  const preview = (s.stages['private-preview'] ?? 0) + (s.stages['public-preview'] ?? 0);
  const tiles = [
    { n: s.items.length, label: 'Features' },
    { n: preview, label: 'In preview' },
    { n: s.stages['rolling-out'] ?? 0, label: 'Rolling out' },
    { n: s.stages.ga ?? 0, label: 'Generally available' },
    { n: s.recent, label: `Milestones, last ${WINDOW_DAYS} days` },
    { n: s.upcoming, label: `Milestones, next ${WINDOW_DAYS} days` },
  ];

  return (
    <div className="topics topic-page">
      <Link
        className="link-btn topic-back"
        href={`/topics${serializeState({ ...state, topic: undefined, item: undefined })}`}
      >
        ‹ All topics
      </Link>
      <div className="topics-head">
        <div>
          <span className="eyebrow">Topic</span>
          <h1 className="display">{s.topic.label}</h1>
          <p className="muted">
            {plural(s.items.length, 'feature')} in{' '}
            {s.families.length === 1 ? '1 family' : `${s.families.length} families`}:{' '}
            {s.families.map((f) => `${f.family} (${f.count})`).join(', ')}
            {hidden > 0 && ` · ${hidden} more hidden by your filters`}
          </p>
        </div>
      </div>
      {filters}
      <section className="topic-share" aria-labelledby="share-h">
        <h2 className="eyebrow" id="share-h">
          What they share
        </h2>
        <ul className="topic-terms">
          {s.topic.products.map((p) => (
            <li key={`p:${p}`} className="term-product">
              {p}
            </li>
          ))}
          {s.topic.terms.map((t) => (
            <li key={`t:${t}`}>{t}</li>
          ))}
        </ul>
        <p className="muted">
          The members read {Math.round(s.topic.cohesion * 100)}% alike on average (similarity to the
          topic&apos;s centre). They&apos;re grouped by meaning, so some share few words.
        </p>
      </section>
      <ul className="topic-tiles" aria-label="Topic numbers">
        {tiles.map((t) => (
          <li key={t.label}>
            <span className="num">{t.n.toLocaleString()}</span>
            <span>{t.label}</span>
          </li>
        ))}
      </ul>

      <section className="tl topic-tl" aria-label={`Timeline of ${s.topic.label}`}>
        <div className="tl-names">
          <div className="tl-corner eyebrow">Feature</div>
          {rows.map((r) => {
            const sel = r.item.id === state.item;
            return (
              <button
                key={r.item.id}
                className={`namebtn${sel ? ' sel' : ''}`}
                type="button"
                aria-pressed={sel}
                aria-label={describe(r)}
                data-tip={r.item.title}
                onClick={() => onSelect(r.item.id)}
              >
                <span className={`g g-${r.item.stage}`} />
                <span className="namebtn-text">
                  <span className="namebtn-name">
                    {trimProductPrefix(r.item.title, r.item.products[0] ?? '')}
                  </span>
                  <span className="namebtn-sub">
                    {r.item.products[0] ?? r.item.productFamily} · {r.item.productFamily}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        <div className="tl-scroll">
          <div className="tl-track">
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
              {rows.map((r) => (
                <Track
                  key={r.item.id}
                  r={r}
                  selected={r.item.id === state.item}
                  onSelect={() => onSelect(r.item.id)}
                />
              ))}
            </div>
            {now > 0 && now < 100 && (
              <div className="tl-today" aria-hidden="true" style={{ left: `${now}%` }} />
            )}
          </div>
        </div>
      </section>
      {undated.length > 0 && (
        <p className="muted">Without dates: {undated.map((i) => i.title).join('; ')}.</p>
      )}
    </div>
  );
}
