// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import type { AccessToken } from '@azure/identity';
import { m365Adapter } from '../src/adapters/m365.js';
import { azureAdapter, type AzureRawItem } from '../src/adapters/azure.js';
import type { M365RawItem } from '../src/adapters/m365.js';
import { createAiEnricher, parseSuggestion } from '../src/enrichment/ai.js';
import { accessFromSource, applyAccessRules } from '../src/enrichment/rules.js';
import programs from '../src/enrichment/programs.json' with { type: 'json' };
import { mergeItem } from '../src/ingest/merge.js';
import { NOW, sampleJson } from './fixtures.js';
import { mappedItem, silentLogger } from './helpers.js';

describe('programs.json', () => {
  it('has unique ids, valid regexes and https links', () => {
    const ids = programs.rules.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of programs.rules) {
      const m = r.match as { productsAny?: string[]; textAny?: string[] };
      for (const p of [...(m.productsAny ?? []), ...(m.textAny ?? [])])
        expect(() => new RegExp(p)).not.toThrow();
      for (const l of r.access.links) expect(l.url).toMatch(/^https:\/\//);
      expect(r.access.steps.length).toBeGreaterThan(0);
    }
  });
});

describe('applyAccessRules', () => {
  it('matches rules in order and marks them rule-based', () => {
    const [teams, frontier, azure, ga, planned] = applyAccessRules([
      mappedItem('1', { products: ['Microsoft Teams'], stage: 'public-preview' }),
      mappedItem('2', { title: 'Researcher in Frontier', stage: 'public-preview' }),
      mappedItem('3', { source: 'azure', productFamily: 'Azure', products: ['Azure Monitor'] }),
      mappedItem('4', { stage: 'ga' }),
      mappedItem('5', { stage: 'planned', products: ['Viva'] }),
    ]);
    expect(teams!.howToAccess).toMatchObject({ method: 'tenant-setting', confidence: 'rule-based' });
    expect(teams!.howToAccess.links[0]!.url).toContain('public-preview-doc-updates');
    expect(frontier!.howToAccess.links[0]!.label).toBe('Frontier program');
    expect(azure!.howToAccess.method).toBe('self-serve-portal');
    expect(ga!.howToAccess.method).toBe('automatic');
    expect(planned!.howToAccess.method).toBe('unknown');
  });

  it('prefers a sign-up link from the source text', () => {
    const item = mappedItem('1', {
      source: 'azure',
      productFamily: 'Azure',
      stage: 'private-preview',
      descriptionHtml:
        '<p>Try it: <a href="https://aka.ms/foo-preview-signup">this form</a> or <a href="https://learn.microsoft.com/x">docs</a></p>',
    });
    expect(accessFromSource(item)).toEqual({
      method: 'signup-form',
      steps: ['Sign up using the form linked in the announcement.'],
      links: [{ label: 'this form', url: 'https://aka.ms/foo-preview-signup' }],
      confidence: 'from-source',
    });
    expect(accessFromSource({ ...item, stage: 'ga' })).toBeUndefined();
  });

  it('gives every preview item from the real samples a rule or leaves it explicitly unknown', () => {
    const m365 = m365Adapter.map(sampleJson<M365RawItem[]>('m365-roadmap.sample.json'), { now: NOW });
    const azure = azureAdapter.map(sampleJson<{ value: AzureRawItem[] }>('azure-updates.sample.json').value, {
      now: NOW,
    });
    const enriched = applyAccessRules([...m365, ...azure]);
    const previews = enriched.filter((i) => i.stage === 'public-preview');
    expect(previews.length).toBeGreaterThan(0);
    expect(previews.every((i) => i.howToAccess.method !== 'unknown')).toBe(true);
    expect(
      enriched.every((i) => ['rule-based', 'from-source', 'unknown'].includes(i.howToAccess.confidence)),
    ).toBe(true);
  });
});

describe('AI enrichment', () => {
  it('accepts only well-formed suggestions', () => {
    expect(
      parseSuggestion('{"method":"signup-form","steps":["Fill in the form"],"requirements":[]}'),
    ).toEqual({
      method: 'signup-form',
      steps: ['Fill in the form'],
      links: [],
      confidence: 'ai-suggested',
    });
    expect(parseSuggestion('{"method":"unknown","steps":[]}')).toBeUndefined();
    expect(parseSuggestion('{"method":"teleport"}')).toBeUndefined();
    expect(parseSuggestion('not json')).toBeUndefined();
  });

  it('calls Azure OpenAI with a managed-identity token, within budget, for unknown previews only', async () => {
    const calls: { url: string; auth: string }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, auth: (init.headers as Record<string, string>).Authorization! });
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"method":"contact-microsoft","steps":["Ask"]}' } }],
        }),
      );
    }) as unknown as typeof fetch;
    const credential = { getToken: async () => ({ token: 'tok', expiresOnTimestamp: 0 }) as AccessToken };
    const enrich = createAiEnricher({
      endpoint: 'https://aoai.example/',
      deployment: 'gpt',
      credential,
      maxItemsPerRun: 1,
      logger: silentLogger,
      fetchImpl,
    });
    const make = (id: string, stage: 'public-preview' | 'ga') =>
      mergeItem(undefined, mappedItem(id, { stage }), '2026-12-01T00:00:00Z', { recordAdded: false }).item;
    const out = await enrich([make('1', 'ga'), make('2', 'public-preview'), make('3', 'public-preview')]);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(
      'https://aoai.example/openai/deployments/gpt/chat/completions?api-version=2024-10-21',
    );
    expect(calls[0]!.auth).toBe('Bearer tok');
    expect(out.map((i) => i.howToAccess.confidence)).toEqual(['unknown', 'ai-suggested', 'unknown']);
  });
});
