// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SAMPLES = new URL('../../docs/source-samples/', import.meta.url);

/** Reads a saved source sample (real responses captured in Phase 0). */
export function sample(name: string): string {
  return readFileSync(fileURLToPath(new URL(name, SAMPLES)), 'utf8');
}

export function sampleJson<T>(name: string): T {
  return JSON.parse(sample(name)) as T;
}

/** Fixed "now" for date-relative stage decisions: the day the samples were captured. */
export const NOW = new Date('2026-12-05T12:00:00Z');
