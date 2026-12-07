// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
/**
 * Azure Functions (Node v4 programming model) entry point.
 * HTTP: /api/items, /api/items/{id}, /api/products, /api/changes, /api/sources, /api/health
 * Timer: ingestion every 6 hours. Manual run: POST /api/admin/ingest (function key required).
 */
import { app, type HttpRequest, type HttpResponseInit, type InvocationContext } from '@azure/functions';
import type { Logger } from '../adapters/types.js';
import { loadConfig } from '../config.js';
import { createAppContext, type AppContext } from '../context.js';
import { encodeResponse } from '../http-api/encode.js';
import { createApiService, type ApiResponse, type ApiService } from '../http-api/service.js';
import { runIngestion } from '../ingest/run.js';
import { INGEST_SCHEDULE, startedByHand } from '../ingest/schedule.js';

const contextLogger = (ctx: InvocationContext): Logger => ({
  info: (m, p) => ctx.log(m, p ? JSON.stringify(p) : ''),
  warn: (m, p) => ctx.warn(m, p ? JSON.stringify(p) : ''),
  error: (m, p) => ctx.error(m, p ? JSON.stringify(p) : ''),
});

let appContext: Promise<AppContext> | undefined;
let api: Promise<ApiService> | undefined;

function getAppContext(logger: Logger): Promise<AppContext> {
  appContext ??= createAppContext(loadConfig(), logger).catch((e: unknown) => {
    appContext = undefined; // retry on the next invocation
    throw e;
  });
  return appContext;
}

function getApi(logger: Logger): Promise<ApiService> {
  api ??= getAppContext(logger).then((c) =>
    createApiService(c.store, {
      relations: c.relations,
      resources: c.resources,
      ingestion: {
        enabled: c.adapters.map((a) => a.id),
        // The timer runs every 6 hours; a longer minimum interval makes sources wait for a later tick.
        intervalHours: Math.max(6, c.config.minIntervalHours),
        fullSyncDays: c.config.fullSyncDays,
      },
    }),
  );
  return api;
}

function http(name: string, route: string, run: (svc: ApiService, req: HttpRequest) => Promise<ApiResponse>) {
  app.http(name, {
    methods: ['GET'],
    authLevel: 'anonymous',
    route,
    handler: async (req: HttpRequest, ctx: InvocationContext): Promise<HttpResponseInit> => {
      try {
        const res = await run(await getApi(contextLogger(ctx)), req);
        return encodeResponse(res, req.headers.get('accept-encoding'));
      } catch (e) {
        ctx.error('request failed', e);
        return { status: 500, jsonBody: { error: 'Internal error' } };
      }
    },
  });
}

http('items', 'items', (svc, req) => svc.items(req.query));
http('item', 'items/{id}', (svc, req) => svc.item(req.params.id ?? ''));
http('related', 'items/{id}/related', (svc, req) => svc.related(req.params.id ?? ''));
http('resources', 'items/{id}/resources', (svc, req) => svc.resources(req.params.id ?? ''));
http('resourceIndex', 'resources', (svc) => svc.resourceIndex());
http('graph', 'graph', (svc) => svc.graph());
http('topics', 'topics', (svc) => svc.topics());
http('products', 'products', (svc) => svc.products());
http('changes', 'changes', (svc, req) => svc.changes(req.query));
http('sources', 'sources', (svc) => svc.sources());
http('health', 'health', (svc) => svc.health());

async function ingest(ctx: InvocationContext, overrides: { force?: boolean; full?: boolean }) {
  const logger = contextLogger(ctx);
  const c = await getAppContext(logger);
  const results = await runIngestion(c.ingestOptions(logger, overrides));
  for (const r of results) {
    // One structured line per source; App Insights picks these up as traces.
    logger.info(`ingest.${r.status}`, { ...r });
  }
  // Embeddings and the 3D map. A failure here never fails the ingestion.
  try {
    await c.updateRelations(logger);
  } catch (e) {
    logger.error('relations failed', { error: e instanceof Error ? e.message : String(e) });
  }
  return results;
}

app.timer('ingestTimer', {
  // Every 6 hours, at minute 7 so we don't hit sources exactly on the hour with everyone else.
  schedule: INGEST_SCHEDULE,
  runOnStartup: false,
  handler: async (timer, ctx) => {
    // A run started by hand (the portal's Test/Run, or POST /admin/functions/ingestTimer with the master
    // key) is forced: it reads every source now instead of only those not read in the last 6 hours. On
    // Azure this is the way to run ingestion by hand: the Static Web App's sign-in check sits in front of
    // the HTTP routes. The host passes the same timer data either way, so the start time decides.
    const manual = startedByHand(new Date(), timer?.isPastDue ?? false);
    if (manual) contextLogger(ctx).info('ingest started by hand: forced', {});
    const results = await ingest(ctx, manual ? { force: true } : {});
    if (results.some((r) => r.status === 'failed')) {
      ctx.warn('one or more sources failed', JSON.stringify(results.filter((r) => r.status === 'failed')));
    }
  },
});

app.timer('resourcesTimer', {
  // Hourly, at minute 37: "learn more" links for active items, a slice per run (the time budget keeps
  // each run short), so the first fill takes about a day and later runs only refresh what is due.
  schedule: '0 37 * * * *',
  runOnStartup: false,
  handler: async (_timer, ctx) => {
    const logger = contextLogger(ctx);
    try {
      const c = await getAppContext(logger);
      await c.updateResources(logger);
    } catch (e) {
      logger.error('resources failed', { error: e instanceof Error ? e.message : String(e) });
    }
  },
});

app.http('ingestNow', {
  methods: ['POST'],
  authLevel: 'function',
  route: 'admin/ingest',
  handler: async (req, ctx) => {
    // force skips the 6-hour gap check for this run only; adapters still pace their requests.
    const results = await ingest(ctx, {
      force: req.query.get('force') === 'true',
      full: req.query.get('full') === 'true',
    });
    return { status: 200, jsonBody: results };
  },
});
