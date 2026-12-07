// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import { SAME_FEATURE_SCORE, similarityKind } from '../src/relations';

const hi = SAME_FEATURE_SCORE + 0.04;

describe('similarityKind', () => {
  it('needs a high score', () => {
    const a = { source: 'm365' as const, title: 'A', products: [] };
    const b = { source: 'edge' as const, title: 'A', products: [] };
    expect(similarityKind(a, b, SAME_FEATURE_SCORE - 0.01)).toBe('similar');
    expect(similarityKind(a, b, hi)).toBe('same-feature');
  });

  it('within one source, needs the same title once the product prefix is removed', () => {
    const outlook = {
      source: 'm365' as const,
      title: 'Outlook: Summarize email with Copilot chat in Outlook',
      products: ['Outlook'],
    };
    const copilot = {
      source: 'm365' as const,
      title: 'Microsoft Copilot (Microsoft 365): Summarize email with Copilot chat in Outlook',
      products: ['Microsoft Copilot (Microsoft 365)'],
    };
    expect(similarityKind(outlook, copilot, hi)).toBe('same-feature');

    const v1 = {
      source: 'azure' as const,
      title: 'Azure Sphere OS version 22.04',
      products: ['Azure Sphere'],
    };
    const v2 = {
      source: 'azure' as const,
      title: 'Azure Sphere OS version 23.02',
      products: ['Azure Sphere'],
    };
    expect(similarityKind(v1, v2, 0.94)).toBe('similar');
  });
});
