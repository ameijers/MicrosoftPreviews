// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import type { SourceId } from '@radar/shared';
import { AZURE_API_URL } from './azure.js';
import { FABRIC_HOME, fabricItemsUrl } from './fabric.js';
import { GITHUB_FEED, GRAPH_FEED, WINDOWS_INSIDER_FEED } from './feeds.js';
import { ADAPTERS } from './index.js';
import { EDGE_PAGES, LEARN_PAGES, LIFECYCLE_PAGES, type LearnPage } from './learn.js';
import { M365_API_URL } from './m365.js';
import { GRAPH_MESSAGES } from './messageCenter.js';

export interface Endpoint {
  label: string;
  url: string;
}

const LEARN_LABELS: Record<string, string> = {
  'intune-in-development': 'Microsoft Intune (in development)',
  'm365-copilot': 'Microsoft 365 Copilot release notes',
  'windows-deprecated': 'Windows deprecated features',
  'azure-devops': 'Azure DevOps features timeline',
  'windows-message-center': 'Windows message center',
};

const learnEndpoint = (p: LearnPage): Endpoint => ({
  label: LEARN_LABELS[p.key] ?? p.products.join(', '),
  url: p.url,
});

/** The addresses each source's adapter reads, for the Sources page. */
export const SOURCE_ENDPOINTS: Record<SourceId, Endpoint[]> = {
  m365: [{ label: 'Roadmap API', url: M365_API_URL }],
  azure: [{ label: 'Azure Updates API', url: AZURE_API_URL }],
  fabric: [
    { label: 'Product list (roadmap home page)', url: FABRIC_HOME },
    { label: 'Features per product (one request per product ID)', url: fabricItemsUrl('') },
  ],
  learn: LEARN_PAGES.map(learnEndpoint),
  edge: EDGE_PAGES.map((p) => ({ label: 'Edge Beta channel release notes', url: p.url })),
  'windows-insider': [{ label: 'Blog RSS feed', url: WINDOWS_INSIDER_FEED }],
  github: [{ label: 'Changelog RSS feed', url: GITHUB_FEED }],
  lifecycle: LIFECYCLE_PAGES.map((p) => ({ label: `Ending support in ${p.key.slice(4)}`, url: p.url })),
  graph: [{ label: 'Changelog RSS feed', url: GRAPH_FEED }],
  'message-center': [{ label: 'Graph: service announcement messages', url: GRAPH_MESSAGES }],
};

export const isIncremental = (id: SourceId) => Boolean(ADAPTERS[id]?.incremental);
