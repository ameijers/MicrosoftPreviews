// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
/**
 * Updates embeddings, related items and the 3D map for the current store (ingestion does this too).
 *
 *   npm run relations              # embed new/changed items, rebuild the map if anything changed
 *   npm run relations -- --force   # rebuild the map even if nothing changed
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { consoleLogger } from '../adapters/types.js';
import { loadConfig } from '../config.js';
import { createAppContext } from '../context.js';

const { values } = parseArgs({ options: { force: { type: 'boolean', default: false } } });
const env: NodeJS.ProcessEnv = {
  ...process.env,
  RELATIONS_TIME_BUDGET_MINUTES: process.env.RELATIONS_TIME_BUDGET_MINUTES ?? '120',
};
if ((env.STORAGE_MODE ?? 'memory') === 'memory') {
  env.DATA_DIR ??= resolve(fileURLToPath(new URL('../../../', import.meta.url)), '.data');
}
const ctx = await createAppContext(loadConfig(env), consoleLogger);
const result = await ctx.updateRelations(consoleLogger, { force: values.force });
if (!result) console.log('FEATURE_RELATIONS is off.');
else console.table([result]);
