// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { SOURCES, STAGES, type ItemSummary } from '@radar/shared';

/**
 * Quotes a CSV cell. Cells starting with = + - @ (or tab/CR) are prefixed with a quote so spreadsheet apps
 * don't evaluate them as formulas (CSV injection).
 */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) || safe !== value ? `"${safe.replace(/"/g, '""')}"` : safe;
}

const COLUMNS: [string, (i: ItemSummary) => string][] = [
  ['Title', (i) => i.title],
  ['Product family', (i) => i.productFamily],
  ['Products', (i) => i.products.join('; ')],
  ['Stage', (i) => STAGES[i.stage].label],
  ['Preview', (i) => i.dates.previewStart?.label ?? ''],
  ['Rollout', (i) => i.dates.rolloutStart?.label ?? ''],
  ['GA', (i) => i.dates.gaDate?.label ?? ''],
  ['Retirement', (i) => i.dates.retirementDate?.label ?? ''],
  ['Announced', (i) => i.dates.announced?.label ?? ''],
  ['Source', (i) => SOURCES[i.source].label],
  ['Source URL', (i) => i.sourceUrl],
  ['Last changed', (i) => i.lastModified.slice(0, 10)],
  ['Radar ID', (i) => i.id],
];

export function toCsv(items: ItemSummary[]): string {
  const lines = [COLUMNS.map(([h]) => csvCell(h)).join(',')];
  for (const item of items) lines.push(COLUMNS.map(([, get]) => csvCell(get(item))).join(','));
  // BOM so Excel opens UTF-8 correctly.
  return String.fromCharCode(0xfeff) + lines.join('\r\n') + '\r\n';
}

export function downloadCsv(items: ItemSummary[], filename = 'preview-radar.csv') {
  const url = URL.createObjectURL(new Blob([toCsv(items)], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
