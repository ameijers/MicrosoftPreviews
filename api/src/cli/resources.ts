// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
/**
 * Collects "learn more" links for active items in the current store (the Functions app does this
 * hourly). Searches are paced per site, so a full first fill takes several hours.
 *
 *   npm run resources                    # what is due, for up to 15 minutes
 *   npm run resources -- --limit 20      # at most 20 items
 *   npm run resources -- --minutes 120   # a longer run
 *   npm run resources -- --id 0123456789abcdef   # one item now
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { consoleLogger } from '../adapters/types.js';
import { loadConfig } from '../config.js';
import { createAppContext } from '../context.js';

const { values } = parseArgs({
  options: {
    limit: { type: 'string' },
    minutes: { type: 'string' },
    id: { type: 'string', multiple: true },
  },
});
const env: NodeJS.ProcessEnv = { ...process.env };
if (values.minutes) env.RESOURCES_TIME_BUDGET_MINUTES = values.minutes;
if ((env.STORAGE_MODE ?? 'memory') === 'memory') {
  env.DATA_DIR ??= resolve(fileURLToPath(new URL('../../../', import.meta.url)), '.data');
}
const ctx = await createAppContext(loadConfig(env), consoleLogger);
const result = await ctx.updateResources(consoleLogger, {
  ...(values.limit ? { limit: Number(values.limit) } : {}),
  ...(values.id?.length ? { ids: values.id } : {}),
});
if (!result) console.log('FEATURE_RESOURCES is off.');
else console.table([result]);
