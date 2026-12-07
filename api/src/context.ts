// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { join } from 'node:path';
import { DefaultAzureCredential, type TokenCredential } from '@azure/identity';
import { ADAPTERS, enabledAdapters } from './adapters/index.js';
import type { Logger, SourceAdapter } from './adapters/types.js';
import type { Config } from './config.js';
import { createEnricher } from './enrichment/index.js';
import { createHttpClient, type HttpClient } from './http/httpClient.js';
import type { IngestOptions } from './ingest/run.js';
import { BlobSnapshotStore } from './storage/blobSnapshotStore.js';
import { CosmosStore } from './storage/cosmosStore.js';
import { FileSnapshotStore, MemoryStore } from './storage/memoryStore.js';
import type { ItemStore, SnapshotStore } from './storage/types.js';
import { runRelations, type RelationsOptions, type RelationsResult } from './relations/build.js';
import { createLocalEmbedder } from './relations/embedder.js';
import { BlobRelationsStore, FileRelationsStore, type RelationsStore } from './relations/store.js';
import { createProviders } from './resources/providers.js';
import { runResources, type ResourcesOptions, type ResourcesResult } from './resources/run.js';
import { BlobResourcesStore, FileResourcesStore, type ResourcesStore } from './resources/store.js';

export interface AppContext {
  config: Config;
  store: ItemStore;
  snapshots: SnapshotStore;
  http: HttpClient;
  adapters: SourceAdapter[];
  credential?: TokenCredential;
  relations: RelationsStore;
  resources: ResourcesStore;
  ingestOptions(logger: Logger, overrides?: Partial<IngestOptions>): IngestOptions;
  /** Updates embeddings and the graph after an ingestion; does nothing when FEATURE_RELATIONS=false. */
  updateRelations(
    logger: Logger,
    overrides?: Partial<RelationsOptions>,
  ): Promise<RelationsResult | undefined>;
  /** Collects "learn more" links for active items; does nothing when FEATURE_RESOURCES=false. */
  updateResources(
    logger: Logger,
    overrides?: Partial<ResourcesOptions>,
  ): Promise<ResourcesResult | undefined>;
}

/** Builds the store, snapshot store, HTTP client and adapters from config. */
export async function createAppContext(config: Config, logger: Logger): Promise<AppContext> {
  const needsAzure =
    config.storageMode === 'cosmos' ||
    Boolean(config.snapshots.accountUrl) ||
    config.features.aiEnrichment ||
    (config.features.messageCenter && !config.graph.clientSecret);
  const credential = needsAzure
    ? new DefaultAzureCredential(
        config.managedIdentityClientId ? { managedIdentityClientId: config.managedIdentityClientId } : {},
      )
    : undefined;

  const store: ItemStore =
    config.storageMode === 'cosmos'
      ? new CosmosStore({
          endpoint: config.cosmos.endpoint!,
          database: config.cosmos.database,
          ...(config.cosmos.key ? { key: config.cosmos.key } : { credential: credential! }),
          logger,
        })
      : new MemoryStore(config.dataDir ? join(config.dataDir, 'store.json') : undefined);
  await store.init();

  const snapshots: SnapshotStore = config.snapshots.accountUrl
    ? new BlobSnapshotStore(config.snapshots.accountUrl, config.snapshots.container, credential!)
    : new FileSnapshotStore(config.dataDir ? join(config.dataDir, 'raw') : undefined);

  const relations: RelationsStore = config.snapshots.accountUrl
    ? new BlobRelationsStore(config.snapshots.accountUrl, config.relations.container, credential!)
    : new FileRelationsStore(config.dataDir ? join(config.dataDir, 'relations') : undefined);

  const resources: ResourcesStore = config.snapshots.accountUrl
    ? new BlobResourcesStore(config.snapshots.accountUrl, config.resources.container, credential!)
    : new FileResourcesStore(config.dataDir ? join(config.dataDir, 'resources') : undefined);

  const http = createHttpClient({
    ...(config.userAgent ? { userAgent: config.userAgent } : {}),
    onRetry: (r) => logger.warn('http retry', r as unknown as Record<string, unknown>),
  });

  const adapters = enabledAdapters(config, credential).filter(
    (a) => !config.sources || config.sources.includes(a.id),
  );
  const enrich = createEnricher(config, credential);

  return {
    config,
    store,
    snapshots,
    http,
    adapters,
    ...(credential ? { credential } : {}),
    relations,
    resources,
    updateResources: async (log, overrides) => {
      if (!config.features.resources) return undefined;
      return runResources({
        store,
        relations,
        resources,
        providers: createProviders({
          http,
          logger: log,
          ...(config.resources.githubToken ? { githubToken: config.resources.githubToken } : {}),
          ...(config.resources.stackExchangeKey
            ? { stackExchangeKey: config.resources.stackExchangeKey }
            : {}),
        }),
        embedder: () => createLocalEmbedder({ logger: log }),
        logger: log,
        timeBudgetMs: config.resources.timeBudgetMinutes * 60_000,
        ...overrides,
      });
    },
    updateRelations: async (log, overrides) => {
      if (!config.features.relations) return undefined;
      return runRelations({
        store,
        relations,
        embedder: () => createLocalEmbedder({ logger: log }),
        logger: log,
        timeBudgetMs: config.relations.timeBudgetMinutes * 60_000,
        ...overrides,
      });
    },
    ingestOptions: (log, overrides) => ({
      adapters,
      store,
      snapshots,
      http,
      logger: log,
      enrich,
      minIntervalHours: config.minIntervalHours,
      fullSyncDays: config.fullSyncDays,
      ...overrides,
    }),
  };
}

export { ADAPTERS };
