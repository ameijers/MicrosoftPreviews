// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { SOURCES, STAGES, type ItemDates, type ItemSummary } from '@radar/shared';
import { FAMILY_ORDER } from './facets';

/** One feature in an exported report: what it is, where it stands and when. */
export interface ReportItem {
  id: string;
  title: string;
  products: string;
  stage: string;
  /** "Preview Nov 2026 · GA Q1 2027". */
  dates: string;
  source: string;
  /** Only https links; anything else is left out. */
  url?: string;
}

export interface Report {
  title: string;
  /** What the export covers: "Quarter view, Q4 2026". */
  scope: string;
  /** The applied filters in words, or "None". */
  filters: string;
  /** The page with these filters, to open them again. */
  link: string;
  generated: string;
  count: number;
  groups: { family: string; items: ReportItem[] }[];
}

const DATE_KEYS: [keyof ItemDates, string][] = [
  ['announced', 'Announced'],
  ['previewStart', 'Preview'],
  ['rolloutStart', 'Rollout'],
  ['gaDate', 'GA'],
  ['retirementDate', 'Retirement'],
];

export function datesOf(dates: ItemDates): string {
  return DATE_KEYS.flatMap(([k, label]) => (dates[k] ? [`${label} ${dates[k]!.label}`] : [])).join(' · ');
}

/** The earliest date the item has, to sort by. */
const firstDate = (d: ItemDates) =>
  DATE_KEYS.map(([k]) => d[k]?.value)
    .filter((v): v is string => Boolean(v))
    .sort()[0] ?? '9999';

const httpsOnly = (url: string) => (/^https:\/\//i.test(url) ? url : undefined);

export function buildReport(
  items: ItemSummary[],
  info: { scope: string; filters: string; link: string },
  now = new Date(),
): Report {
  const byFamily = new Map<string, ItemSummary[]>();
  for (const i of items) byFamily.set(i.productFamily, [...(byFamily.get(i.productFamily) ?? []), i]);
  const order = (f: string) => {
    const i = FAMILY_ORDER.indexOf(f as (typeof FAMILY_ORDER)[number]);
    return i < 0 ? FAMILY_ORDER.length : i;
  };
  const groups = [...byFamily.entries()]
    .sort(([a], [b]) => order(a) - order(b) || a.localeCompare(b))
    .map(([family, list]) => ({
      family,
      items: list
        .slice()
        .sort(
          (a, b) => firstDate(a.dates).localeCompare(firstDate(b.dates)) || a.title.localeCompare(b.title),
        )
        .map((i): ReportItem => {
          const url = httpsOnly(i.sourceUrl);
          return {
            id: i.id,
            title: i.title,
            products: i.products.join(', '),
            stage: STAGES[i.stage].label,
            dates: datesOf(i.dates),
            source: SOURCES[i.source].label,
            ...(url ? { url } : {}),
          };
        }),
    }));
  return {
    title: 'Preview Radar',
    ...info,
    generated: now.toISOString().slice(0, 10),
    count: items.length,
    groups,
  };
}

/** Escapes text so Markdown shows it as written (no links, emphasis, headings or HTML from titles). */
export function mdText(s: string): string {
  return s.replace(/[\\`*_[\]<>#|~]/g, (c) => `\\${c}`).replace(/\s+/g, ' ');
}

const mdUrl = (url: string) => url.replace(/[()\s<>]/g, (c) => encodeURIComponent(c));

export function toMarkdown(r: Report): string {
  const out = [
    `# ${mdText(r.title)}: ${mdText(r.scope)}`,
    '',
    `- **Features:** ${r.count}`,
    `- **Filters:** ${mdText(r.filters)}`,
    `- **Exported:** ${r.generated}`,
    `- **Open in Preview Radar:** <${mdUrl(r.link)}>`,
    '',
    'Data from public Microsoft sources. Dates are as precise as the source gives them.',
  ];
  for (const g of r.groups) {
    out.push('', `## ${mdText(g.family)} (${g.items.length})`, '');
    for (const i of g.items) {
      const title = `**${mdText(i.title)}**`;
      const facts = [i.stage, i.dates].filter(Boolean).join(' · ');
      const source = i.url ? `[${mdText(i.source)}](${mdUrl(i.url)})` : mdText(i.source);
      out.push(
        `- ${title}  `,
        `  ${mdText(facts)}  `,
        `  ${i.products ? `${mdText(i.products)} · ` : ''}${source}`,
      );
    }
  }
  return out.join('\n') + '\n';
}

export function download(text: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
