// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
/**
 * Fetches one source live, maps it, and prints a summary plus a few items.
 *
 *   npm run fetch:sample -- m365
 *   npm run fetch:sample -- azure --since 2026-11-01 --show 3
 *   npm run fetch:sample -- azure --max-pages 2 --out ./tmp/azure.json
 */
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { STAGE_ORDER, type MappedItem, type SourceId } from '@radar/shared';
import { ADAPTERS, consoleLogger } from '../adapters/index.js';
import { createHttpClient } from '../http/httpClient.js';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    since: { type: 'string' },
    show: { type: 'string', default: '2' },
    'max-pages': { type: 'string' },
    out: { type: 'string' },
  },
});

const sourceId = positionals[0] as SourceId | undefined;
const adapter = sourceId ? ADAPTERS[sourceId] : undefined;
if (!adapter) {
  console.error(
    `Usage: npm run fetch:sample -- <${Object.keys(ADAPTERS).join('|')}> [--since YYYY-MM-DD] [--show N] [--max-pages N] [--out file.json]`,
  );
  process.exit(1);
}

const since = values.since ? new Date(values.since) : undefined;
if (since && Number.isNaN(since.getTime())) {
  console.error(`Invalid --since date: ${values.since}`);
  process.exit(1);
}

const count = <K extends string>(items: MappedItem[], key: (i: MappedItem) => K) =>
  items.reduce<Record<string, number>>((acc, i) => ((acc[key(i)] = (acc[key(i)] ?? 0) + 1), acc), {});

const http = createHttpClient({
  onRetry: (r) => consoleLogger.warn('retrying', r),
});

const started = Date.now();
const result = await adapter.fetch({
  http,
  logger: consoleLogger,
  ...(since ? { since } : {}),
  ...(values['max-pages'] ? { maxPages: Number(values['max-pages']) } : {}),
});
const items = adapter.map(result.raw, { now: new Date(), logger: consoleLogger });

const byStage = count(items, (i) => i.stage);
console.log(
  `\n${adapter.label}: ${items.length} items in ${((Date.now() - started) / 1000).toFixed(1)}s (${result.requests} request(s), ${result.full ? 'full' : 'incremental'})`,
);
console.log(
  'By stage:   ',
  Object.fromEntries(STAGE_ORDER.filter((s) => byStage[s]).map((s) => [s, byStage[s]])),
);
console.log(
  'By family:  ',
  count(items, (i) => i.productFamily),
);
console.log(
  'By kind:    ',
  count(items, (i) => i.kind),
);
const withDates = items.filter((i) => Object.keys(i.dates).length > 0).length;
console.log(`With dates:  ${withDates}/${items.length}`);

const show = Number(values.show);
if (show > 0) {
  const sample = [...items].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, show);
  console.log(`\nNewest ${sample.length}:`);
  console.log(JSON.stringify(sample, null, 2));
}

if (values.out) {
  writeFileSync(values.out, JSON.stringify(items, null, 2));
  console.log(`\nWrote ${items.length} items to ${values.out}`);
}
