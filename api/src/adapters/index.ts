// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import type { TokenCredential } from '@azure/identity';
import type { SourceId } from '@radar/shared';
import type { Config } from '../config.js';
import { azureAdapter } from './azure.js';
import { fabricAdapter } from './fabric.js';
import { githubAdapter, graphAdapter, windowsInsiderAdapter } from './feeds.js';
import { edgeAdapter, learnAdapter, lifecycleAdapter } from './learn.js';
import { m365Adapter } from './m365.js';
import { createMessageCenterAdapter } from './messageCenter.js';
import type { SourceAdapter } from './types.js';

/** All always-on adapters, in ingestion order (primary sources first). */
export const ADAPTERS: Partial<Record<SourceId, SourceAdapter>> = {
  m365: m365Adapter as SourceAdapter,
  azure: azureAdapter as SourceAdapter,
  fabric: fabricAdapter as SourceAdapter,
  learn: learnAdapter as SourceAdapter,
  edge: edgeAdapter as SourceAdapter,
  'windows-insider': windowsInsiderAdapter as SourceAdapter,
  github: githubAdapter as SourceAdapter,
  lifecycle: lifecycleAdapter as SourceAdapter,
  graph: graphAdapter as SourceAdapter,
};

/** The adapters to run for this configuration; feature-flagged sources are added when enabled. */
export function enabledAdapters(config: Config, credential?: TokenCredential): SourceAdapter[] {
  const list = Object.values(ADAPTERS);
  if (config.features.messageCenter) {
    list.push(
      createMessageCenterAdapter({
        ...config.graph,
        ...(credential ? { credential } : {}),
      }) as SourceAdapter,
    );
  }
  return list;
}

export * from './types.js';
export {
  azureAdapter,
  edgeAdapter,
  fabricAdapter,
  githubAdapter,
  graphAdapter,
  learnAdapter,
  lifecycleAdapter,
  m365Adapter,
  windowsInsiderAdapter,
};
