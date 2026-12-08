// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { useMemo, useState } from 'react';
import type { ItemSummary } from '@radar/shared';
import type { ViewState } from '../state';
import {
  isUnread,
  MAX_WATCHED,
  validWebhook,
  watchActions,
  type ChangeKind,
  type Frequency,
  type RuleId,
  type WatchState,
} from '../watch';
import type { WatchData } from '../watchData';
import { Link } from './common';
import {
  BellOffIcon,
  CalendarIcon,
  CloseIcon,
  DocIcon,
  SearchIcon,
  StatusChangeIcon,
  TickIcon,
  WarnIcon,
} from './icons';

const RULES: { id: RuleId; label: string; hint: string }[] = [
  {
    id: 'status',
    label: 'A feature changes status',
    hint: 'Private preview, public preview, GA, retirement',
  },
  { id: 'dates', label: 'An announced date moves', hint: 'Earlier or later than last announced' },
  {
    id: 'msdocs',
    label: 'Microsoft publishes something new',
    hint: 'Docs, blogs and samples from Microsoft',
  },
  { id: 'community', label: 'Community content appears', hint: 'Third-party articles, Q&A and repos' },
  { id: 'retire', label: 'A retirement is coming up', hint: '90, 30 and 7 days before' },
];

const FREQ: { id: Frequency; label: string }[] = [
  { id: 'instant', label: 'Instant' },
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'off', label: 'Off' },
];

type Tab = 'all' | ChangeKind;
const TABS: { id: Tab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'status', label: 'Status' },
  { id: 'date', label: 'Dates' },
  { id: 'content', label: 'New content' },
];

const FEED_PAGE = 40;
const RESULTS = 8;

function Switch({
  on,
  label,
  hint,
  onToggle,
}: {
  on: boolean;
  label: string;
  hint: string;
  onToggle: () => void;
}) {
  return (
    <button className="sw" type="button" aria-pressed={on} onClick={onToggle}>
      <span className="sw-text">
        <span className="sw-label">{label}</span>
        <span className="sw-hint">{hint}</span>
      </span>
      <span className="sw-track" aria-hidden="true">
        <span className="sw-knob" />
      </span>
    </button>
  );
}

interface Props {
  all: ItemSummary[];
  watch: WatchState;
  data: WatchData;
  state: ViewState;
  today: string;
  onChange: (patch: Partial<ViewState>) => void;
}

/** Watchlist and alerts (design/screens/Watchlist.dc.html): watched features, what changed, alert settings. */
export function WatchlistView({ all, watch, data, state, today, onChange }: Props) {
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<Tab>('all');
  const [limit, setLimit] = useState(FEED_PAGE);
  const { settings } = watch;
  const read = useMemo(() => new Set(watch.read), [watch.read]);

  const results = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (needle.length < 2) return [];
    const watched = new Set(watch.ids);
    const out: ItemSummary[] = [];
    for (const i of all) {
      if (watched.has(i.id)) continue;
      if (i.title.toLowerCase().includes(needle) || i.products.some((p) => p.toLowerCase().includes(needle)))
        out.push(i);
      if (out.length >= RESULTS) break;
    }
    return out;
  }, [q, all, watch.ids]);

  const counts = useMemo(() => {
    const c: Record<Tab, number> = { all: data.feed.length, status: 0, date: 0, content: 0 };
    for (const e of data.feed) c[e.kind]++;
    return c;
  }, [data.feed]);
  const feed = tab === 'all' ? data.feed : data.feed.filter((e) => e.kind === tab);
  const full = watch.ids.length >= MAX_WATCHED;
  const webhookBad = settings.teamsUrl !== '' && !validWebhook(settings.teamsUrl);

  return (
    <div className="wl" id="main" tabIndex={-1}>
      <section className="wl-list" aria-labelledby="wl-title">
        <div className="wl-head">
          <h1 id="wl-title" className="display">
            Watchlist
          </h1>
          <span className="num">
            {data.cards.length} {data.cards.length === 1 ? 'feature' : 'features'}
          </span>
        </div>

        <div className="wl-add">
          <label className="searchbox">
            <SearchIcon />
            <span className="visually-hidden">Find a feature to watch</span>
            <input
              type="search"
              placeholder="Add a feature to watch…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              disabled={full}
            />
          </label>
          {full && <p className="num">You can watch up to {MAX_WATCHED} features.</p>}
          {results.length > 0 && (
            <ul className="wl-results" aria-label="Features to watch">
              {results.map((i) => (
                <li key={i.id}>
                  <span className={`g g-${i.stage}`} />
                  <span className="wl-result-text">
                    <span className="wl-result-name">{i.title}</span>
                    <span className="num">{i.productFamily}</span>
                  </span>
                  <button
                    type="button"
                    className="btn btn-primary"
                    aria-label={`Watch ${i.title}`}
                    onClick={() => {
                      watchActions.toggle(i.id);
                      setQ('');
                    }}
                  >
                    Watch
                  </button>
                </li>
              ))}
            </ul>
          )}
          {q.trim().length >= 2 && results.length === 0 && (
            <p className="num" aria-live="polite">
              No unwatched feature matches “{q.trim()}”.
            </p>
          )}
        </div>

        {data.cards.length > 0 ? (
          <ul className="wl-cards">
            {data.cards.map((c) => (
              <li key={c.item.id} className="wl-card">
                <div className="wl-card-top">
                  <span className={`g g-${c.status}`} />
                  <span className="wl-card-title">
                    <Link className="wl-card-name" href={`/timeline?item=${c.item.id}`}>
                      {c.item.title}
                    </Link>
                    <span className="wl-card-sub">
                      {c.item.productFamily} · {c.statusLabel}
                    </span>
                  </span>
                  <button
                    className="ibtn"
                    type="button"
                    aria-label={`Stop watching ${c.item.title}`}
                    data-tip="Stop watching"
                    onClick={() => watchActions.toggle(c.item.id)}
                  >
                    <BellOffIcon />
                  </button>
                </div>
                <div className="wl-card-next">
                  {c.next ? (
                    <>
                      <span className="faint">Next</span>
                      <span className="wl-next">
                        <span className={`g g-${c.next.stage}`} />
                        {c.next.label} · {c.next.date}
                      </span>
                      <span className="wl-when">{c.next.when}</span>
                    </>
                  ) : c.since ? (
                    <>
                      <span className="faint">Since</span>
                      <span className="wl-next">{c.since.date}</span>
                      <span className="wl-when">{c.since.when}</span>
                    </>
                  ) : (
                    <span className="faint">The source gives no dates yet</span>
                  )}
                </div>
                {c.moved && (
                  <span className="wl-moved">
                    <WarnIcon />
                    {c.moved}
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="wl-empty">
            You’re not watching anything yet. Add a feature above, or use Watch on any feature in the other
            views.
          </p>
        )}
      </section>

      <section className="wl-feed" aria-labelledby="wl-feed-title">
        <div className="wl-feed-head">
          <div className="wl-feed-title">
            <h2 id="wl-feed-title" className="display">
              What changed
            </h2>
            <span className="muted">Changes to the features you watch, newest first</span>
          </div>
          <button
            className="btn"
            type="button"
            disabled={data.unread === 0}
            onClick={() => watchActions.markRead(data.feed.map((e) => e.id))}
          >
            <TickIcon />
            Mark all as read
          </button>
        </div>
        <div className="tabs" role="group" aria-label="Kind of change">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className="tab"
              aria-pressed={tab === t.id}
              onClick={() => {
                setTab(t.id);
                setLimit(FEED_PAGE);
              }}
            >
              {t.label}
              <span className="tab-count">{counts[t.id]}</span>
            </button>
          ))}
        </div>
        {feed.length > 0 && (
          <ol className="wl-events" aria-label="Changes">
            {feed.slice(0, limit).map((e) => {
              const unread = isUnread(e, read, today);
              return (
                <li key={e.id} className={`wl-event${unread ? ' unread' : ''}`}>
                  <span className="wl-event-date">
                    {e.when}
                    {unread && (
                      <span className="wl-new">
                        <span className="wl-new-dot" aria-hidden="true" />
                        New
                      </span>
                    )}
                  </span>
                  <span className={`wl-event-icon k-${e.kind}`} aria-hidden="true">
                    {e.kind === 'status' ? (
                      <StatusChangeIcon />
                    ) : e.kind === 'date' ? (
                      <CalendarIcon />
                    ) : (
                      <DocIcon />
                    )}
                  </span>
                  <span className="wl-event-body">
                    <span className="wl-event-product">{e.product}</span>
                    <span className="wl-event-text">{e.text}</span>
                    {e.href && e.src && (
                      <a href={e.href} target="_blank" rel="noopener noreferrer" className="wl-event-src">
                        {e.src}
                        <span className="visually-hidden"> (opens in a new tab)</span>
                      </a>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        {feed.length > limit && (
          <button className="btn wl-more" type="button" onClick={() => setLimit((n) => n + FEED_PAGE)}>
            Show {Math.min(FEED_PAGE, feed.length - limit)} more
          </button>
        )}
        {data.loading && (
          <p className="muted" aria-live="polite">
            Loading changes…
          </p>
        )}
        {!data.loading && feed.length === 0 && (
          <p className="wl-feed-empty">
            {data.cards.length === 0
              ? 'Nothing here yet: watch a feature to follow its changes.'
              : 'Nothing here yet for the features you watch.'}
          </p>
        )}
        <p className="num">
          Status and date changes are those the sources made since the radar began tracking them; new content
          is what the related-content search found, dated in the last 12 months.
        </p>
      </section>

      <aside className="wl-settings" aria-label="Alert settings">
        <section>
          <h2 className="eyebrow">Alert me when</h2>
          {RULES.map((r) => (
            <Switch
              key={r.id}
              on={settings.rules[r.id]}
              label={r.label}
              hint={r.hint}
              onToggle={() =>
                watchActions.settings({ rules: { ...settings.rules, [r.id]: !settings.rules[r.id] } })
              }
            />
          ))}
        </section>

        <section>
          <h2 className="eyebrow">Deliver to</h2>
          <div className="wl-email">
            <span className="sw-label">Email</span>
            <div className="segmented" role="group" aria-label="Email frequency">
              {FREQ.map((f) => (
                <button
                  key={f.id}
                  className="seg"
                  type="button"
                  aria-pressed={settings.freq === f.id}
                  onClick={() => watchActions.settings({ freq: f.id })}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
          <Switch
            on={settings.teams}
            label="Microsoft Teams channel"
            hint="Post each alert to a channel"
            onToggle={() => watchActions.settings({ teams: !settings.teams })}
          />
          {settings.teams && (
            <label className="wl-field-label">
              Channel webhook URL
              <input
                className="field"
                type="url"
                inputMode="url"
                placeholder="https://…"
                value={settings.teamsUrl}
                aria-invalid={webhookBad}
                aria-describedby={webhookBad ? 'wl-webhook-err' : undefined}
                onChange={(e) => watchActions.settings({ teamsUrl: e.target.value.trim() })}
              />
              {webhookBad && (
                <span id="wl-webhook-err" className="wl-err">
                  Enter an https address from your channel’s Workflows or Incoming Webhook settings.
                </span>
              )}
            </label>
          )}
          <Switch
            on={settings.rss}
            label="RSS feed"
            hint="Follow your watchlist in any reader"
            onToggle={() => watchActions.settings({ rss: !settings.rss })}
          />
          {settings.rss && (
            <div className="wl-rss">
              <span className="field wl-rss-url">Available once the feed endpoint is built</span>
              <button className="btn" type="button" disabled aria-label="Copy feed address">
                Copy
              </button>
            </div>
          )}
        </section>

        <p className="wl-note">
          Alerts only cover features on your watchlist. Your source filters from the other views apply here
          too, so hidden sources never trigger an alert.
        </p>
        {state.hide.length > 0 && (
          <div className="wl-hidden">
            <span className="eyebrow">Hidden sources</span>
            <ul aria-label="Hidden sources">
              {state.hide.map((d) => (
                <li key={d} className="chip chip-ex">
                  <span>{d}</span>
                  <button
                    type="button"
                    className="chipx"
                    aria-label={`Show results from ${d} again`}
                    onClick={() => onChange({ hide: state.hide.filter((x) => x !== d) })}
                  >
                    <CloseIcon />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="wl-note wl-note-warn">
          Not sent yet: delivery needs sign-in and a server-side store, which the radar doesn’t have. Your
          watchlist and these choices are saved in this browser only.
        </p>
      </aside>
    </div>
  );
}
