// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
/**
 * Local API server: the same handlers as the Azure Functions app, on plain Node http.
 * No Functions Core Tools, Azure account or Cosmos emulator needed (STORAGE_MODE=memory by default).
 *
 *   npm run dev:api                 # serves .data/store.json (fill it with `npm run ingest`)
 *   npm run dev:api -- --seed       # in-memory, seeded from docs/source-samples (offline; used by e2e)
 *   npm run dev:api -- --ingest     # runs a live ingestion on start if the store is empty
 */
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { consoleLogger } from '../adapters/types.js';
import { loadConfig } from '../config.js';
import { createAppContext } from '../context.js';
import { encodeResponse } from '../http-api/encode.js';
import { createApiService, type ApiResponse } from '../http-api/service.js';
import { runIngestion } from '../ingest/run.js';
import { sampleAdapters } from './samples.js';

const { values } = parseArgs({
  options: {
    port: { type: 'string', default: process.env.PORT ?? '7071' },
    seed: { type: 'boolean', default: false },
    ingest: { type: 'boolean', default: false },
  },
});

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
const env = { ...process.env };
if (values.seed)
  delete env.DATA_DIR; // seeded data stays in memory
else env.DATA_DIR ??= resolve(repoRoot, '.data');

const config = loadConfig(env);
const ctx = await createAppContext(config, consoleLogger);
const api = createApiService(ctx.store, {
  cacheTtlMs: 2000,
  relations: ctx.relations,
  resources: ctx.resources,
  ingestion: {
    enabled: ctx.adapters.map((a) => a.id),
    intervalHours: Math.max(6, config.minIntervalHours),
    fullSyncDays: config.fullSyncDays,
  },
});

if (values.seed) {
  const results = await runIngestion(
    ctx.ingestOptions(consoleLogger, { adapters: sampleAdapters(ctx.adapters), force: true }),
  );
  consoleLogger.info('seeded from docs/source-samples', {
    items: results.reduce((n, r) => n + (r.fetched ?? 0), 0),
  });
  await ctx
    .updateRelations(consoleLogger)
    .catch((e: unknown) =>
      consoleLogger.warn('relations skipped (run npm run fetch:model?)', { error: String(e) }),
    );
} else if (values.ingest && (await ctx.store.loadSummaries()).length === 0) {
  consoleLogger.info('store is empty; running a live ingestion (Azure Updates takes about 2 minutes)');
  void runIngestion(ctx.ingestOptions(consoleLogger));
}

const routes: [RegExp, (m: RegExpMatchArray, q: URLSearchParams) => Promise<ApiResponse>][] = [
  [/^\/api\/items\/?$/, (_m, q) => api.items(q)],
  [/^\/api\/items\/([^/]+)\/related$/, (m) => api.related(decodeURIComponent(m[1]!))],
  [/^\/api\/items\/([^/]+)\/resources$/, (m) => api.resources(decodeURIComponent(m[1]!))],
  [/^\/api\/items\/([^/]+)$/, (m) => api.item(decodeURIComponent(m[1]!))],
  [/^\/api\/resources\/?$/, () => api.resourceIndex()],
  [/^\/api\/graph\/?$/, () => api.graph()],
  [/^\/api\/topics\/?$/, () => api.topics()],
  [/^\/api\/products\/?$/, () => api.products()],
  [/^\/api\/changes\/?$/, (_m, q) => api.changes(q)],
  [/^\/api\/sources\/?$/, () => api.sources()],
  [/^\/api\/health\/?$/, () => api.health()],
];

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  try {
    if (req.method === 'POST' && url.pathname === '/api/admin/ingest') {
      const results = await runIngestion(
        ctx.ingestOptions(consoleLogger, {
          force: url.searchParams.get('force') === 'true',
          full: url.searchParams.get('full') === 'true',
        }),
      );
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(results));
      return;
    }
    if (req.method !== 'GET') {
      res.writeHead(405).end();
      return;
    }
    for (const [pattern, handler] of routes) {
      const m = url.pathname.match(pattern);
      if (!m) continue;
      const out = encodeResponse(await handler(m, url.searchParams), req.headers['accept-encoding']);
      res.writeHead(out.status, out.headers).end(out.body);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json' }).end('{"error":"Not found"}');
  } catch (e) {
    consoleLogger.error('request failed', { url: url.pathname, error: String(e) });
    res.writeHead(500, { 'Content-Type': 'application/json' }).end('{"error":"Internal error"}');
  }
});

// Bound to localhost only: the admin route has no auth here.
server.listen(Number(values.port), '127.0.0.1', () => {
  consoleLogger.info(
    `API listening on http://localhost:${values.port}/api (storage: ${ctx.store.kind}${config.dataDir ? `, ${config.dataDir}` : ''})`,
  );
});
