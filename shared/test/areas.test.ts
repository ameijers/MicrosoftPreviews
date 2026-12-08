// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import { AREAS, areaLabel, areasOf } from '../src/areas.js';

const teams = (title: string, summary = '') => areasOf({ products: ['Microsoft Teams'], title, summary });

describe('product areas', () => {
  it('puts Teams features in the areas their words name', () => {
    expect(teams('Microsoft Teams: Voice phishing detection for external calls')).toEqual([
      'Microsoft Teams::calling',
    ]);
    expect(teams('Microsoft Teams: Real-time queue metrics in the Queues app')).toContain(
      'Microsoft Teams::calling',
    );
    expect(teams('Microsoft Teams: Live captions in town halls')).toEqual(['Microsoft Teams::meetings']);
    expect(teams('Microsoft Teams: Pin messages in channels')).toEqual(['Microsoft Teams::chat']);
  });

  it('can put one feature in several areas, and uses the summary too', () => {
    expect(teams('Microsoft Teams: Copilot in meetings')).toEqual([
      'Microsoft Teams::meetings',
      'Microsoft Teams::copilot',
    ]);
    expect(teams('Microsoft Teams: New option', 'Admins can set a policy for PSTN calls.')).toEqual([
      'Microsoft Teams::calling',
      'Microsoft Teams::admin',
    ]);
  });

  it('matches whole words only', () => {
    // "recall" and "phoneme" are not calling; "roomy" is not rooms.
    expect(teams('Microsoft Teams: Recall phonemes in a roomy layout')).toEqual(['Microsoft Teams::other']);
  });

  it('gives each product its own areas, and none to products without rules', () => {
    expect(
      areasOf({
        products: ['Microsoft Teams', 'Microsoft Copilot (Microsoft 365)', 'SharePoint'],
        title: 'Copilot Chat in Teams meetings',
      }),
    ).toEqual([
      'Microsoft Teams::meetings',
      'Microsoft Teams::copilot',
      'Microsoft Copilot (Microsoft 365)::chat',
      'Microsoft Copilot (Microsoft 365)::apps',
    ]);
    expect(areasOf({ products: ['SharePoint'], title: 'Anything' })).toEqual([]);
  });

  it('labels areas, with "Other …" for the rest', () => {
    expect(areaLabel('Microsoft Teams', 'calling')).toBe('Calling & phone');
    expect(areaLabel('Microsoft Teams', 'other')).toBe('Other Teams');
    expect(areaLabel('Microsoft Copilot (Microsoft 365)', 'other')).toBe('Other Copilot');
  });

  it('has unique ids per product, none named "other"', () => {
    for (const rules of Object.values(AREAS)) {
      const ids = rules.map((r) => r.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).not.toContain('other');
    }
  });
});
