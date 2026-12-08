// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import type { Report } from '../report';

/**
 * The PDF / print layout: the same report as the Markdown export, in black on white. It's only in the
 * page while printing; the print stylesheet hides everything else.
 */
export function PrintReport({ report: r }: { report: Report }) {
  return (
    <article className="print-report" aria-label="Print report">
      <header>
        <h1>
          {r.title}: {r.scope}
        </h1>
        <dl>
          <dt>Features</dt>
          <dd>{r.count}</dd>
          <dt>Filters</dt>
          <dd>{r.filters}</dd>
          <dt>Exported</dt>
          <dd>{r.generated}</dd>
          <dt>Open in Preview Radar</dt>
          <dd>
            <a href={r.link}>{r.link}</a>
          </dd>
        </dl>
        <p>Data from public Microsoft sources. Dates are as precise as the source gives them.</p>
      </header>
      {r.groups.map((g) => (
        <section key={g.family}>
          <h2>
            {g.family} ({g.items.length})
          </h2>
          <ul>
            {g.items.map((i) => (
              <li key={i.id}>
                <strong>{i.title}</strong>
                <span className="pr-facts">
                  {i.stage}
                  {i.dates ? ` · ${i.dates}` : ''}
                </span>
                <span className="pr-source">
                  {i.products ? `${i.products} · ` : ''}
                  {i.url ? <a href={i.url}>{i.source}</a> : i.source}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </article>
  );
}
