// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
/**
 * Runs an ingestion from the command line, into the store selected by STORAGE_MODE
 * (memory mode writes .data/store.json by default, which `npm run dev:api` then serves).
 *
 *   npm run ingest                       # every enabled source, honouring the 6-hour gap
 *   npm run ingest -- --force m365       # one source, ignoring the gap
 *   npm run ingest -- --full azure       # full fetch instead of incremental
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { consoleLogger } from '../adapters/types.js';
import { loadConfig } from '../config.js';
import { createAppContext } from '../context.js';
import { runIngestion } from '../ingest/run.js';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { force: { type: 'boolean', default: false }, full: { type: 'boolean', default: false } },
});

const env = { ...process.env };
if ((env.STORAGE_MODE ?? 'memory') === 'memory') {
  env.DATA_DIR ??= resolve(fileURLToPath(new URL('../../../', import.meta.url)), '.data');
}
const ctx = await createAppContext(loadConfig(env), consoleLogger);
const adapters = positionals.length ? ctx.adapters.filter((a) => positionals.includes(a.id)) : ctx.adapters;
if (adapters.length === 0) {
  console.error(`No matching sources. Available: ${ctx.adapters.map((a) => a.id).join(', ')}`);
  process.exit(1);
}

const results = await runIngestion(
  ctx.ingestOptions(consoleLogger, { adapters, force: values.force, full: values.full }),
);
console.table(
  results.map(({ source, status, full, fetched, written, changes, removed, reason }) => ({
    source,
    status,
    full,
    fetched,
    written,
    changes,
    removed,
    reason,
  })),
);
const relations = await ctx.updateRelations(consoleLogger);
if (relations) console.table([relations]);
process.exit(results.some((r) => r.status === 'failed') ? 1 : 0);
