// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { SOURCES, type SourceId } from '@radar/shared';

/**
 * All runtime settings come from environment variables (app settings in Azure, local.settings.json for
 * Functions Core Tools, or the shell for the dev server). None of them is a secret: Azure access uses
 * managed identity, and optional keys are Key Vault references resolved by the platform.
 */
export interface Config {
  storageMode: 'memory' | 'cosmos';
  /** Memory mode: directory for store.json and raw snapshots. Unset = nothing written to disk. */
  dataDir?: string;
  cosmos: { endpoint?: string; database: string; key?: string };
  snapshots: { accountUrl?: string; container: string };
  /** Client id of a user-assigned managed identity, if one is used instead of the system-assigned one. */
  managedIdentityClientId?: string;
  /** Sources to ingest (default: every implemented source that is enabled by its feature flag). */
  sources?: SourceId[];
  minIntervalHours: number;
  fullSyncDays: number;
  userAgent?: string;
  features: {
    messageCenter: boolean;
    aiEnrichment: boolean;
    /** Embeddings, related items and the 3D map (on unless FEATURE_RELATIONS=false). */
    relations: boolean;
    /** "Learn more" links for active items (on unless FEATURE_RESOURCES=false). */
    resources: boolean;
  };
  relations: { container: string; timeBudgetMinutes: number };
  resources: {
    container: string;
    timeBudgetMinutes: number;
    /** Optional GitHub token (a Key Vault reference in Azure): faster code search. */
    githubToken?: string;
    /** Optional Stack Exchange app key (not a secret): a bigger daily quota. */
    stackExchangeKey?: string;
  };
  ai: { endpoint?: string; deployment?: string; maxItemsPerRun: number };
  graph: { tenantId?: string; clientId?: string; clientSecret?: string };
}

const bool = (v: string | undefined) => /^(1|true|yes|on)$/i.test(v ?? '');
const num = (v: string | undefined, fallback: number) =>
  v && Number.isFinite(Number(v)) ? Number(v) : fallback;
const list = (v: string | undefined) =>
  v
    ?.split(',')
    .map((s) => s.trim())
    .filter(Boolean);

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const mode = (env.STORAGE_MODE ?? 'memory').toLowerCase();
  if (mode !== 'memory' && mode !== 'cosmos')
    throw new Error(`STORAGE_MODE must be memory or cosmos, got ${mode}`);

  const sources = list(env.INGEST_SOURCES);
  const unknown = sources?.filter((s) => !(s in SOURCES));
  if (unknown?.length) throw new Error(`Unknown INGEST_SOURCES: ${unknown.join(', ')}`);

  const cfg: Config = {
    storageMode: mode,
    ...(env.DATA_DIR ? { dataDir: env.DATA_DIR } : {}),
    cosmos: {
      ...(env.COSMOS_ENDPOINT ? { endpoint: env.COSMOS_ENDPOINT } : {}),
      database: env.COSMOS_DATABASE ?? 'radar',
      ...(env.COSMOS_KEY ? { key: env.COSMOS_KEY } : {}),
    },
    snapshots: {
      ...(env.SNAPSHOT_ACCOUNT_URL ? { accountUrl: env.SNAPSHOT_ACCOUNT_URL } : {}),
      container: env.SNAPSHOT_CONTAINER ?? 'raw',
    },
    ...(env.AZURE_CLIENT_ID ? { managedIdentityClientId: env.AZURE_CLIENT_ID } : {}),
    ...(sources ? { sources: sources as SourceId[] } : {}),
    minIntervalHours: num(env.MIN_INTERVAL_HOURS, 6),
    fullSyncDays: num(env.FULL_SYNC_DAYS, 7),
    ...(env.USER_AGENT ? { userAgent: env.USER_AGENT } : {}),
    features: {
      messageCenter: bool(env.FEATURE_MESSAGE_CENTER),
      aiEnrichment: bool(env.FEATURE_AI_ENRICHMENT),
      relations: !/^(0|false|no|off)$/i.test(env.FEATURE_RELATIONS ?? ''),
      resources: !/^(0|false|no|off)$/i.test(env.FEATURE_RESOURCES ?? ''),
    },
    relations: {
      container: env.RELATIONS_CONTAINER ?? 'relations',
      timeBudgetMinutes: num(env.RELATIONS_TIME_BUDGET_MINUTES, 20),
    },
    resources: {
      container: env.RESOURCES_CONTAINER ?? 'resources',
      timeBudgetMinutes: num(env.RESOURCES_TIME_BUDGET_MINUTES, 15),
      // In Azure this is a Key Vault reference: @Microsoft.KeyVault(SecretUri=...)
      ...(env.GITHUB_TOKEN ? { githubToken: env.GITHUB_TOKEN } : {}),
      ...(env.STACKEXCHANGE_KEY ? { stackExchangeKey: env.STACKEXCHANGE_KEY } : {}),
    },
    ai: {
      ...(env.AZURE_OPENAI_ENDPOINT ? { endpoint: env.AZURE_OPENAI_ENDPOINT } : {}),
      ...(env.AZURE_OPENAI_DEPLOYMENT ? { deployment: env.AZURE_OPENAI_DEPLOYMENT } : {}),
      maxItemsPerRun: num(env.AI_MAX_ITEMS_PER_RUN, 25),
    },
    graph: {
      ...(env.GRAPH_TENANT_ID ? { tenantId: env.GRAPH_TENANT_ID } : {}),
      ...(env.GRAPH_CLIENT_ID ? { clientId: env.GRAPH_CLIENT_ID } : {}),
      // In Azure this is a Key Vault reference: @Microsoft.KeyVault(SecretUri=...)
      ...(env.GRAPH_CLIENT_SECRET ? { clientSecret: env.GRAPH_CLIENT_SECRET } : {}),
    },
  };

  if (cfg.minIntervalHours < 6 && !bool(env.ALLOW_FAST_INGEST)) {
    throw new Error(
      'MIN_INTERVAL_HOURS below 6 is not allowed (politeness rule); set ALLOW_FAST_INGEST for tests',
    );
  }
  if (cfg.storageMode === 'cosmos' && !cfg.cosmos.endpoint)
    throw new Error('STORAGE_MODE=cosmos needs COSMOS_ENDPOINT');
  return cfg;
}
