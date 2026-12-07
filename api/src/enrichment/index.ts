// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import type { TokenCredential } from '@azure/identity';
import type { MappedItem, PreviewItem } from '@radar/shared';
import type { Logger } from '../adapters/types.js';
import type { Config } from '../config.js';
import { createAiEnricher } from './ai.js';
import { applyAccessRules } from './rules.js';

export interface Enricher {
  /** Rule-based, runs on every mapped item. */
  rules: (items: MappedItem[], logger: Logger) => Promise<MappedItem[]>;
  /** Optional AI pass, runs only on items about to be written (new or changed). */
  ai?: (items: PreviewItem[], logger: Logger) => Promise<PreviewItem[]>;
}

export function createEnricher(config: Config, credential?: TokenCredential): Enricher {
  const enricher: Enricher = { rules: async (items) => applyAccessRules(items) };
  if (config.features.aiEnrichment) {
    if (!config.ai.endpoint || !config.ai.deployment || !credential) {
      throw new Error('FEATURE_AI_ENRICHMENT needs AZURE_OPENAI_ENDPOINT and AZURE_OPENAI_DEPLOYMENT');
    }
    const { endpoint, deployment, maxItemsPerRun } = config.ai;
    enricher.ai = (items, logger) =>
      createAiEnricher({ endpoint, deployment, credential, maxItemsPerRun, logger })(items);
  }
  return enricher;
}

export { applyAccessRules };
