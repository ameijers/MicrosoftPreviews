// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { useEffect, useState } from 'react';
import type { ItemSummary, RelatedItem } from '@radar/shared';
import { fetchRelated } from '../api';
import { LIFECYCLE_LABEL } from '../facets';
import { useTopics } from '../meaning';
import { whyLinked } from '../relations';
import { serializeState, type ViewState } from '../state';
import { topicsOf } from '../topics';
import { Link } from './common';
import { ChevronRight, TopicsIcon } from './icons';

/** Shown at first; the rest behind "Show all". */
const FIRST = 5;

/** What two features share, in words a reader can check (the link itself comes from meaning). */
export function reasonOf(a: ItemSummary, b: ItemSummary): string {
  const { products, words } = whyLinked(a, b);
  const parts = [
    ...(products.length ? [`same product: ${products.join(', ')}`] : []),
    ...(words.length ? [`both mention ${words.map((w) => `“${w}”`).join(', ')}`] : []),
  ];
  return parts.length ? parts.join(' · ') : 'reads alike, without sharing words';
}

function subOf(r: RelatedItem, other: ItemSummary): string {
  const how =
    r.kind === 'same-feature'
      ? 'the same feature in another source'
      : `${Math.round(r.score * 100)}% similar`;
  return `${LIFECYCLE_LABEL[other.stage] ?? other.stage} · ${other.productFamily} · ${how}`;
}

interface Props {
  item: ItemSummary;
  /** Every feature the app shows: related ones outside it (other years) are left out. */
  byId: Map<string, ItemSummary>;
  state: ViewState;
  onSelect: (id: string) => void;
}

/**
 * Features that read alike, with what each shares, and the topic this feature belongs to: the
 * similarity data where people already look, in every view's details panel.
 */
export function SimilarFeatures({ item, byId, state, onSelect }: Props) {
  const [related, setRelated] = useState<{ id: string; available: boolean; items: RelatedItem[] }>();
  const [all, setAll] = useState(false);
  const topics = useTopics();
  useEffect(() => {
    const ctrl = new AbortController();
    setAll(false);
    fetchRelated(item.id, ctrl.signal)
      .then((r) => setRelated({ id: item.id, available: r.available, items: r.items }))
      .catch(() => !ctrl.signal.aborted && setRelated({ id: item.id, available: false, items: [] }));
    return () => ctrl.abort();
  }, [item.id]);

  const topic = topics ? topicsOf(topics.topics, item.id)[0] : undefined;
  const ready = related?.id === item.id;
  const list = ready
    ? related.items.flatMap((r) => {
        const other = byId.get(r.id);
        return other && r.id !== item.id ? [{ r, other }] : [];
      })
    : [];
  const shown = all ? list : list.slice(0, FIRST);

  return (
    <section aria-labelledby="similar-h" className="similar">
      <div className="detail-section-head">
        <h3 id="similar-h">Similar features</h3>
        {ready && <span className="num">{list.length}</span>}
      </div>
      {topic && (
        <Link
          className="similar-topic"
          href={`/topics${serializeState({ ...state, item: undefined, topic: topic.id })}`}
        >
          <TopicsIcon size={14} />
          <span>
            Topic: <strong>{topic.label}</strong>
            <span className="muted"> · {topic.members.length} features</span>
          </span>
        </Link>
      )}
      {ready && !related.available && (
        <p className="muted detail-text">Similar features appear once the meaning map has been built.</p>
      )}
      {ready && related.available && list.length === 0 && (
        <p className="muted detail-text">No other feature reads closely alike.</p>
      )}
      {shown.length > 0 && (
        <ul className="similar-list">
          {shown.map(({ r, other }) => (
            <li key={r.id}>
              <button className="conn" type="button" onClick={() => onSelect(r.id)}>
                <span className={`g g-${other.stage}`} />
                <span className="conn-text">
                  <span className="conn-name">{other.title}</span>
                  <span className="conn-sub">{subOf(r, other)}</span>
                  <span className="conn-why">{reasonOf(item, other)}</span>
                </span>
                <ChevronRight />
              </button>
            </li>
          ))}
        </ul>
      )}
      {list.length > FIRST && (
        <button type="button" className="link-btn" onClick={() => setAll((v) => !v)}>
          {all ? 'Show fewer' : `Show all ${list.length}`}
        </button>
      )}
    </section>
  );
}
