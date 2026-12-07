// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { useEffect, useState } from 'react';
import { COLLECTION_METHODS, RESOURCE_PROVIDERS, type SourceInfo, type SourcesResponse } from '@radar/shared';
import { fetchSources } from '../api';
import { Link } from './common';

const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function Time({ iso }: { iso: string | undefined }) {
  if (!iso) return <span className="muted">Never</span>;
  return <time dateTime={iso}>{when.format(new Date(iso))}</time>;
}

type Status = { label: string; kind: 'ok' | 'failed' | 'pending' | 'off' };

function status(s: SourceInfo): Status {
  if (!s.enabled) return { label: 'Switched off', kind: 'off' };
  if (s.lastError) return { label: 'Last run failed', kind: 'failed' };
  if (s.lastSuccess) return { label: 'Up to date', kind: 'ok' };
  return { label: 'Not read yet', kind: 'pending' };
}

/** The quarter board, filtered to one source. */
const itemsHref = (id: string) => `/?src=${id}`;

function SourceCard({ s }: { s: SourceInfo }) {
  const st = status(s);
  const headingId = `source-${s.id}`;
  return (
    <li className={`source-card source-${st.kind}`}>
      <article aria-labelledby={headingId}>
        <header className="source-head">
          <h3 id={headingId}>{s.label}</h3>
          <span className={`source-status status-${st.kind}`}>{st.label}</span>
        </header>
        <p>{s.description}</p>
        {s.lastError && (
          <p className="source-error">
            <strong>Error:</strong> {s.lastError}
          </p>
        )}
        <dl className="source-facts">
          <div>
            <dt>Read from</dt>
            <dd>{COLLECTION_METHODS[s.method]}</dd>
          </div>
          <div>
            <dt>Each run</dt>
            <dd>{s.incremental ? 'Only what changed since the last run' : 'Everything, every time'}</dd>
          </div>
          <div>
            <dt>Items in the radar</dt>
            <dd>{s.itemCount.toLocaleString()}</dd>
          </div>
          <div>
            <dt>Last updated</dt>
            <dd>
              <Time iso={s.lastSuccess} />
            </dd>
          </div>
          {s.incremental && (
            <div>
              <dt>Last full read</dt>
              <dd>
                <Time iso={s.lastFull} />
              </dd>
            </div>
          )}
        </dl>
        <details className="source-endpoints">
          <summary>
            {s.endpoints.length === 1 ? 'Address read' : `${s.endpoints.length} addresses read`}
          </summary>
          <ul>
            {s.endpoints.map((e) => (
              <li key={e.url}>
                {e.label}: <code className="url">{e.url}</code>
              </li>
            ))}
          </ul>
        </details>
        <p className="source-links">
          <a href={s.homepage} target="_blank" rel="noopener noreferrer">
            Open {s.label}
            <span className="visually-hidden"> (opens in a new tab)</span>
          </a>
          {s.itemCount > 0 && <Link href={itemsHref(s.id)}>Show its items</Link>}
        </p>
      </article>
    </li>
  );
}

/** /sources: every source the radar reads, what it covers and how its last run went. */
export function SourcesPage() {
  const [data, setData] = useState<SourcesResponse | undefined>();
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    const ctrl = new AbortController();
    fetchSources(ctrl.signal)
      .then(setData)
      .catch((e: unknown) => {
        if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : String(e));
      });
    return () => ctrl.abort();
  }, []);

  const enabled = data?.sources.filter((s) => s.enabled) ?? [];
  const off = data?.sources.filter((s) => !s.enabled) ?? [];

  return (
    <main id="results" className="sources-page" tabIndex={-1}>
      <p>
        <Link href="/">← Back to the radar</Link>
      </p>
      <h2>Sources</h2>
      {error && <p>Could not load the sources ({error}). Is the API running?</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data && (
        <>
          <p className="sources-intro">
            The radar reads {enabled.length} public Microsoft sources every {data.intervalHours} hours.
            Sources that can be read incrementally fetch only what changed, and get a full read every{' '}
            {data.fullSyncDays} days so items the source has removed are noticed. Dates and stages are taken
            from the source as given.
          </p>
          <ul className="source-list">
            {enabled.map((s) => (
              <SourceCard key={s.id} s={s} />
            ))}
          </ul>
          {off.length > 0 && (
            <>
              <h2>Available, switched off</h2>
              <ul className="source-list">
                {off.map((s) => (
                  <SourceCard key={s.id} s={s} />
                ))}
              </ul>
            </>
          )}
          <h2>Where "Learn more" links come from</h2>
          <p className="sources-intro">
            For active features (planned, in preview or rolling out, with a date in the last 12 months), the
            radar searches these sites about once a week, and more often while nothing has been found. Each
            hit is compared with the feature's description, and only close matches are kept, as a link with a
            short excerpt.
          </p>
          <ul className="provider-list">
            {Object.entries(RESOURCE_PROVIDERS).map(([id, p]) => (
              <li key={id}>
                <a href={p.homepage}>{p.label}</a> <span className="muted">{p.description}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
