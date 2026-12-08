// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { useEffect, useState } from 'react';
import {
  ACCESS_CONFIDENCE,
  ACCESS_METHODS,
  SOURCES,
  type ItemSummary,
  type PreviewItem,
  type ResourceLink,
  type ResourcesResponse,
} from '@radar/shared';
import { fetchItem, fetchResources } from '../api';
import { domainOf, LIFECYCLE_LABEL, passes, REL_TYPES, relTypeOf, type RelType } from '../facets';
import { lifecycleOf } from '../quarter';
import { clean } from '../sanitize';
import type { ViewState } from '../state';
import { Link } from './common';
import { ExternalIcon, HideIcon, RelationsIcon, TimelineIcon } from './icons';
import { SidePanel } from './SidePanel';
import { SimilarFeatures } from './SimilarFeatures';
import { WatchButton } from './WatchButton';

const formatDate = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });

const TAG = Object.fromEntries(REL_TYPES.map((t) => [t.id, t.tag])) as Record<RelType, string>;
const safeHref = (url: string) => (/^https:\/\//i.test(url) ? url : undefined);

/** "learn.microsoft.com/azure/…/overview": where a link goes, short enough for one line. */
function shortUrl(url: string): string {
  try {
    const u = new URL(url);
    // The language segment ("en-us") says little and takes room.
    const parts = u.pathname.split('/').filter((p) => p && !/^[a-z]{2}-[a-z]{2}$/i.test(p));
    const path = parts.length > 3 ? `${parts.slice(0, 2).join('/')}/…/${parts.at(-1)}` : parts.join('/');
    return `${u.hostname.replace(/^www\./, '')}${path ? `/${path}` : ''}`;
  } catch {
    return url;
  }
}

type Tab = 'all' | RelType;

/** Related content after the content-type, Microsoft-only and hidden-source filters. */
export function visibleLinks(links: ResourceLink[], s: Pick<ViewState, 'rel' | 'ms' | 'hide'>) {
  return links.filter(
    (l) =>
      passes(s.rel, relTypeOf(l.kind)) &&
      (!s.ms || l.origin === 'microsoft') &&
      !s.hide.includes(domainOf(l.url)) &&
      safeHref(l.url),
  );
}

function RelatedContent({
  id,
  state,
  onChange,
  onSelect,
}: {
  id: string;
  state: ViewState;
  onChange: (patch: Partial<ViewState>) => void;
  onSelect: (id: string) => void;
}) {
  const [data, setData] = useState<ResourcesResponse | null | undefined>();
  const [tab, setTab] = useState<Tab>('all');
  useEffect(() => {
    const ctrl = new AbortController();
    setData(undefined);
    setTab('all');
    fetchResources(id, ctrl.signal)
      .then(setData)
      .catch(() => !ctrl.signal.aborted && setData(null));
    return () => ctrl.abort();
  }, [id]);

  const links = data ? visibleLinks(data.links, state) : [];
  const list = links.filter((l) => tab === 'all' || relTypeOf(l.kind) === tab);
  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: links.length },
    ...REL_TYPES.map((t) => ({
      id: t.id,
      label: t.tab,
      count: links.filter((l) => relTypeOf(l.kind) === t.id).length,
    })),
  ];
  const hiddenCount = (data?.links.length ?? 0) - links.length;

  return (
    <section aria-labelledby="related-h">
      <div className="detail-section-head">
        <h3 id="related-h">Related content</h3>
        {data && <span className="num">{links.length} items</span>}
      </div>
      {data === undefined && <p className="muted">Loading…</p>}
      {data === null && <p className="muted">Related content could not be loaded.</p>}
      {data && !data.tracked && (
        <p className="muted detail-text">
          Related content is collected for active features (planned, in preview or rolling out) dated in the
          last 12 months.
        </p>
      )}
      {data?.tracked && !data.checkedAt && (
        <p className="muted detail-text">
          Not searched yet: related content is collected within about a day.
        </p>
      )}
      {data?.tracked && data.checkedAt && (
        <>
          {data.links.length > 0 && (
            <div className="tabs" role="group" aria-label="Content type">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="tab"
                  aria-pressed={tab === t.id}
                  onClick={() => setTab(t.id)}
                >
                  {t.label}
                  <span className="tab-count">{t.count}</span>
                </button>
              ))}
            </div>
          )}
          <ul className="rel rel-links">
            {list.map((l) => {
              const domain = domainOf(l.url);
              return (
                <li key={l.url}>
                  <span className="rel-tag">{TAG[relTypeOf(l.kind)]}</span>
                  <span className="rel-body">
                    {/* The whole card opens the link (the anchor stretches over it in CSS). */}
                    <a href={safeHref(l.url)} target="_blank" rel="noopener noreferrer" data-tip={l.url}>
                      {l.title} <ExternalIcon />
                      <span className="visually-hidden"> (opens in a new tab)</span>
                    </a>
                    <span className="rel-url">{shortUrl(l.url)}</span>
                    <span className="rel-meta">
                      {l.date ? `${formatDate(l.date)} · ` : ''}
                      {l.origin === 'microsoft' ? 'Microsoft' : 'Community'}
                    </span>
                    {l.excerpt && <p className="rel-excerpt">{l.excerpt}</p>}
                  </span>
                  <button
                    type="button"
                    className="chipx hide-btn"
                    aria-label={`Hide every result from ${domain}`}
                    data-tip="Hide everything from this website in related content."
                    onClick={() => onChange({ hide: [...state.hide, domain] })}
                  >
                    <HideIcon />
                  </button>
                </li>
              );
            })}
          </ul>
          {data.links.length === 0 && (
            <p className="muted detail-text">
              Nothing about this feature has been published yet, as far as the search found.
            </p>
          )}
          {data.links.length > 0 && links.length === 0 && (
            <p className="muted detail-text">No related content left after your source filters.</p>
          )}
          {hiddenCount > 0 && links.length > 0 && (
            <p className="num">{hiddenCount} more hidden by your filters.</p>
          )}
          {data.similar.length > 0 && (
            <div>
              <h4 className="eyebrow" style={{ margin: '8px 0 6px' }}>
                Similar, earlier work
              </h4>
              <ul className="rel">
                {data.similar.map((s) => (
                  <li key={s.id}>
                    <span className="rel-body">
                      <button
                        type="button"
                        className="link-btn"
                        style={{ padding: 0, textAlign: 'left' }}
                        onClick={() => onSelect(s.id)}
                      >
                        {s.title}
                      </button>
                      <span className="rel-meta">
                        {Math.round(s.score * 100)}% similar · {visibleLinks(s.links, state).length} links
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}

interface Props {
  item?: ItemSummary;
  state: ViewState;
  search: string;
  today: string;
  onChange: (patch: Partial<ViewState>) => void;
  onSelect: (id: string) => void;
  /** Shown beside the timeline: no "Show on timeline" button. */
  onTimeline?: boolean;
  /** Every feature the app shows, for the similar features list. */
  byId?: Map<string, ItemSummary>;
  /** What the empty panel asks you to pick. */
  pickWhat?: string;
}

/** The selected feature (design/screens/Main.dc.html, right panel). */
export function DetailPanel({
  item,
  state,
  search,
  today,
  onChange,
  onSelect,
  onTimeline,
  byId,
  pickWhat = 'a milestone',
}: Props) {
  const [full, setFull] = useState<PreviewItem | undefined>();
  useEffect(() => {
    if (!item) return;
    const ctrl = new AbortController();
    setFull(undefined);
    fetchItem(item.id, ctrl.signal)
      .then(setFull)
      .catch(() => undefined);
    return () => ctrl.abort();
  }, [item]);

  if (!item)
    return (
      <SidePanel panel="detail" label="Details" name={{ label: 'Selected feature' }}>
        <p className="muted">Select {pickWhat} to see its lifecycle and related content.</p>
      </SidePanel>
    );

  const steps = lifecycleOf(item, today);
  const current = [...steps].reverse().find((s) => s.now);
  const status = current?.stage ?? item.stage;
  const withItem = (path: string) => {
    const p = new URLSearchParams(search);
    p.set('item', item.id);
    return `${path}?${p.toString().replace(/%3A/g, ':')}`;
  };

  return (
    <SidePanel
      panel="detail"
      label="Details"
      marker
      name={{ labelledBy: 'detail-title' }}
      scrollKey={item.id}
    >
      <div className="detail-head">
        <span className="eyebrow">
          {item.productFamily}
          {item.products.length > 0 && ` · ${item.products.slice(0, 2).join(', ')}`}
        </span>
        <h2 id="detail-title">{item.title}</h2>
        <span className="detail-status">
          <span className={`g g-${status}`} />
          {LIFECYCLE_LABEL[status] ?? 'Announced'}
        </span>
      </div>

      {full && (
        <section aria-label="Description">
          <div className="detail-text" dangerouslySetInnerHTML={{ __html: clean(full.descriptionHtml) }} />
        </section>
      )}

      {steps.length > 0 ? (
        <ol className="lifecycle" aria-label="Lifecycle">
          {steps.map((s) => (
            <li key={`${s.stage}:${s.date.value}`} className={s.now ? 'now' : s.planned ? 'planned' : ''}>
              <span className={`g g-${s.stage}`} />
              <span className="stage">{LIFECYCLE_LABEL[s.stage]}</span>
              <span className="date">
                {s.date.precision === 'day' ? formatDate(s.date.value) : s.date.label}
              </span>
              {s.now && <span className="badge-now">Now</span>}
              {s.planned && <span className="badge-planned">Planned</span>}
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted detail-text">The source gives no dates for this feature.</p>
      )}

      <div className="detail-actions">
        {!onTimeline && (
          <Link
            className="btn"
            data-tip="See this feature as a bar from announcement to release, next to related features."
            href={withItem('/timeline')}
          >
            <TimelineIcon size={14} />
            Show on timeline
          </Link>
        )}
        <Link
          className="btn"
          data-tip="See what this feature connects to: the same product, the same topic, linked docs and posts."
          href={withItem('/relations')}
        >
          <RelationsIcon size={14} />
          Explore relations
        </Link>
        <WatchButton id={item.id} title={item.title} />
      </div>

      {byId && <SimilarFeatures item={item} byId={byId} state={state} onSelect={onSelect} />}

      <RelatedContent id={item.id} state={state} onChange={onChange} onSelect={onSelect} />

      {full && (
        <>
          <section aria-labelledby="access-h">
            <div className="detail-section-head">
              <h3 id="access-h">How to get access</h3>
            </div>
            <p className="detail-text">
              <strong>{ACCESS_METHODS[full.howToAccess.method]}</strong>{' '}
              <span className="num">{ACCESS_CONFIDENCE[full.howToAccess.confidence]}</span>
            </p>
            {full.howToAccess.steps.length > 0 && (
              <ol className="access-steps">
                {full.howToAccess.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
            )}
            {full.howToAccess.links.map((l) => (
              <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="detail-text">
                {l.label}
              </a>
            ))}
          </section>

          <section aria-labelledby="facts-h">
            <div className="detail-section-head">
              <h3 id="facts-h">Source</h3>
            </div>
            <dl className="detail-facts">
              <dt>Source</dt>
              <dd>
                <a href={full.sourceUrl} target="_blank" rel="noopener noreferrer">
                  {SOURCES[full.source].label} <ExternalIcon />
                  <span className="visually-hidden"> (opens in a new tab)</span>
                </a>
              </dd>
              {full.sourceStatus && (
                <>
                  <dt>Source status</dt>
                  <dd>{full.sourceStatus}</dd>
                </>
              )}
              <dt>First seen</dt>
              <dd>{formatDate(full.firstSeen)}</dd>
              <dt>Last changed</dt>
              <dd>{formatDate(full.lastModified)}</dd>
            </dl>
          </section>
        </>
      )}
    </SidePanel>
  );
}
