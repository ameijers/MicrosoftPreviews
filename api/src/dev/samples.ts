// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { SourceId } from '@radar/shared';
import { parseFabricJson } from '../adapters/fabric.js';
import { EDGE_PAGES, LEARN_PAGES, LIFECYCLE_PAGES } from '../adapters/learn.js';
import type { SourceAdapter } from '../adapters/types.js';

const SAMPLES = new URL('../../../docs/source-samples/', import.meta.url);

export const readSample = (name: string) => readFileSync(fileURLToPath(new URL(name, SAMPLES)), 'utf8');

/**
 * The raw payload each adapter's fetch() would return, built from the saved samples in docs/source-samples.
 * Used to seed the dev server and the end-to-end tests without touching the network.
 */
export const SAMPLE_RAW: Partial<Record<SourceId, () => unknown>> = {
  m365: () => JSON.parse(readSample('m365-roadmap.sample.json')),
  azure: () => (JSON.parse(readSample('azure-updates.sample.json')) as { value: unknown[] }).value,
  fabric: () => ({
    products: JSON.parse(readSample('fabric-products.sample.json')),
    rows: parseFabricJson(readSample('fabric-roadmap.raw.sample.txt')).results,
  }),
  learn: () => ({
    pages: LEARN_PAGES.map((p) => ({ key: p.key, url: p.url, html: readSample(LEARN_SAMPLE_FILES[p.key]!) })),
  }),
  edge: () => ({
    pages: EDGE_PAGES.map((p) => ({ key: p.key, url: p.url, html: readSample(LEARN_SAMPLE_FILES[p.key]!) })),
  }),
  'windows-insider': () => readSample('windows-insider.rss.sample.xml'),
  github: () => [readSample('github-changelog.rss.sample.xml')],
  // The samples are the 2026 and 2027 pages, whatever this year's page keys are.
  lifecycle: () => ({
    pages: LIFECYCLE_PAGES.map((p, i) => ({
      key: p.key,
      url: p.url,
      html: readSample(`lifecycle-end-of-support-${2026 + i}.sample.html`),
    })),
  }),
  graph: () => readSample('graph-changelog.rss.sample.xml'),
};

export const LEARN_SAMPLE_FILES: Record<string, string> = {
  entra: 'learn-entra-whats-new.sample.html',
  intune: 'learn-intune-whats-new.sample.html',
  'intune-in-development': 'learn-intune-in-development.sample.html',
  'defender-xdr': 'learn-defender-xdr-whats-new.sample.html',
  purview: 'learn-purview-whats-new.sample.html',
  sentinel: 'learn-sentinel-whats-new.sample.html',
  'copilot-studio': 'learn-copilot-studio-whats-new.sample.html',
  fabric: 'learn-fabric-whats-new.sample.html',
  'edge-beta': 'learn-edge-beta-relnotes.sample.html',
  'm365-copilot': 'learn-m365-copilot-release-notes.sample.html',
  'windows-deprecated': 'learn-windows-deprecated.sample.html',
  'azure-devops': 'learn-azure-devops-timeline.sample.html',
  'windows-message-center': 'learn-windows-message-center.sample.html',
};

/** Wraps adapters so fetch() returns the saved sample instead of calling the source. */
export function sampleAdapters(adapters: SourceAdapter[]): SourceAdapter[] {
  return adapters
    .filter((a) => SAMPLE_RAW[a.id])
    .map((a) => ({
      ...a,
      incremental: false,
      fetch: async () => ({
        raw: SAMPLE_RAW[a.id]!(),
        fetchedAt: new Date().toISOString(),
        full: true,
        requests: 0,
      }),
      map: a.map.bind(a),
    }));
}
