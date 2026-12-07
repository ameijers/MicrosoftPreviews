// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import type { ItemResources, PreviewItem, RelationsGraph, ResourceLink } from '@radar/shared';
import { createHttpClient } from '../src/http/httpClient.js';
import { createApiService, describeResources } from '../src/http-api/service.js';
import { mergeItem } from '../src/ingest/merge.js';
import { MODEL_ID, type Embedder } from '../src/relations/embedder.js';
import { FileRelationsStore } from '../src/relations/store.js';
import { createProviders, plainText, type Candidate, type Provider } from '../src/resources/providers.js';
import { searchTerms, withProduct } from '../src/resources/query.js';
import { isDue, normalizeUrl, runResources, selectLinks } from '../src/resources/run.js';
import { tidyExcerpt } from '../src/resources/select.js';
import { FileResourcesStore, type ResourceSet } from '../src/resources/store.js';
import { MemoryStore } from '../src/storage/memoryStore.js';
import { mappedItem, silentLogger } from './helpers.js';

const T0 = '2026-12-01T00:00:00.000Z';
const NOW = new Date('2026-12-05T12:00:00.000Z');
const DAY = 86_400_000;

const unit = (v: number[]) => {
  const n = Math.hypot(...v);
  return Float32Array.from(v.map((x) => x / n));
};

/** Deterministic fake: the vector depends on which topic words the text contains. */
function fakeEmbedder(): Embedder {
  const topics = ['purview', 'teams', 'kubernetes', 'fabric'];
  return {
    model: MODEL_ID,
    dims: 4,
    async embed(texts) {
      return texts.map((t) => unit(topics.map((w) => (t.toLowerCase().includes(w) ? 1 : 0.05))));
    },
  };
}

const link = (over: Partial<ResourceLink> = {}): ResourceLink => ({
  url: 'https://learn.microsoft.com/en-us/teams/a',
  title: 'A',
  kind: 'docs',
  origin: 'microsoft',
  site: 'Microsoft Learn',
  provider: 'learn',
  score: 0.8,
  ...over,
});

const cand = (url: string, title: string, over: Partial<Candidate> = {}): Candidate => ({
  url,
  title,
  kind: 'docs',
  origin: 'microsoft',
  site: 'Microsoft Learn',
  provider: 'learn',
  ...over,
});

describe('searchTerms', () => {
  it('drops the product prefix, stage words, brackets and dates', () => {
    const t = searchTerms({
      title: 'Microsoft Teams: Town halls for 100,000 attendees (Public Preview) - March 2026',
      products: ['Microsoft Teams'],
    });
    expect(t.phrase).toBe('Town halls for 100,000 attendees');
    expect(t.product).toBe('Microsoft Teams');
    expect(t.productShort).toBe('Teams');
    expect(t.keywords).toEqual(['Town', 'halls', '100,000', 'attendees']);
  });

  it('treats the part before a colon as a product name', () => {
    const t = searchTerms({
      title: 'Dynamics 365 Sales: Lead scoring with Copilot [GA]',
      products: ['Dynamics 365 Sales'],
    });
    expect(t.phrase).toBe('Lead scoring with Copilot');
    expect(t.productShort).toBe('Dynamics 365 Sales');
  });

  it('keeps "Microsoft" before a number and adds the product only when missing', () => {
    const t = searchTerms({ title: 'Reports in the admin center', products: ['Microsoft 365 admin center'] });
    expect(t.productShort).toBe('Microsoft 365 admin center');
    const teams = searchTerms({ title: 'Teams: Breakout rooms', products: ['Microsoft Teams'] });
    expect(withProduct(teams, 'Breakout rooms')).toBe('Breakout rooms Teams');
    expect(withProduct(teams, 'Teams breakout rooms')).toBe('Teams breakout rooms');
  });
});

describe('plainText', () => {
  it('strips tags and scripts and decodes entities', () => {
    expect(plainText('<p>Fish &amp; <b>chips</b><script>alert(1)</script> &#39;now&#x27;</p>')).toBe(
      "Fish & chips 'now'",
    );
    expect(plainText('<img src=x onerror=alert(1)>')).toBeUndefined();
  });

  it('cuts long text at a word', () => {
    const out = plainText('word '.repeat(100), 50)!;
    expect(out.length).toBeLessThanOrEqual(51);
    expect(out.endsWith('word…')).toBe(true);
  });
});

describe('selectLinks', () => {
  it('keeps close matches only, a few per kind, and one per title', () => {
    const docs = [0.9, 0.85, 0.8, 0.75, 0.7].map((score, i) =>
      link({ url: `https://learn.microsoft.com/en-us/x/${i}`, title: `Doc ${i}`, score }),
    );
    const out = selectLinks([
      ...docs,
      link({ url: 'https://learn.microsoft.com/en-us/x/low', title: 'Low', score: 0.5 }),
      link({ url: 'https://learn.microsoft.com/s1', title: 'Graph tag', kind: 'sample', score: 0.66 }),
      link({ url: 'https://learn.microsoft.com/s2', title: 'Graph tag', kind: 'sample', score: 0.62 }),
      link({ url: 'https://learn.microsoft.com/s3', title: 'Generic tab', kind: 'sample', score: 0.58 }),
      link({ url: 'https://github.com/c/r', title: 'c/r', kind: 'code', origin: 'community', score: 0.47 }),
    ]);
    expect(out.filter((l) => l.kind === 'docs').map((l) => l.title)).toEqual([
      'Doc 0',
      'Doc 1',
      'Doc 2',
      'Doc 3',
    ]);
    expect(out.filter((l) => l.kind === 'sample').map((l) => l.url)).toEqual([
      'https://learn.microsoft.com/s1',
    ]);
    expect(out.some((l) => l.kind === 'code')).toBe(true);
  });

  it('drops the page chrome from Learn excerpts', () => {
    expect(
      tidyExcerpt(
        'Teams Rooms on Android certified devices - Microsoft Teams',
        'Teams Rooms on Android certified devices Summarize this article for me In this article The program ensures quality.',
      ),
    ).toBe('The program ensures quality.');
    expect(tidyExcerpt('A', 'In this article')).toBeUndefined();
    const [shown] = selectLinks([
      link({ title: 'Plan events - Teams', excerpt: 'Plan events In this article Do X.' }),
    ]);
    expect(shown!.excerpt).toBe('Do X.');
  });

  it('normalises urls for de-duplication', () => {
    expect(normalizeUrl('https://Learn.Microsoft.com/en-us/teams/x/?utm_source=a&tabs=b#top')).toBe(
      'https://learn.microsoft.com/en-us/teams/x?tabs=b',
    );
  });
});

/** A fetch that answers from a table of url prefix → JSON body (or status). */
function fakeFetch(routes: [string, unknown, number?, Record<string, string>?][], calls: string[] = []) {
  return (async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    const hit = routes.find(([prefix]) => url.startsWith(prefix));
    if (!hit) return new Response('not found', { status: 404 });
    const [, body, status = 200, headers = {}] = hit;
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json', ...headers },
    });
  }) as typeof fetch;
}

function providersFor(routes: Parameters<typeof fakeFetch>[0], calls: string[] = []) {
  let clock = NOW.getTime();
  const list = createProviders({
    http: createHttpClient({ fetchImpl: fakeFetch(routes, calls), retries: 0 }),
    logger: silentLogger,
    sleep: async (ms) => {
      clock += ms;
    },
    now: () => clock,
  });
  return Object.fromEntries(list.map((p) => [p.id, p])) as Record<Provider['id'], Provider>;
}

describe('providers', () => {
  const terms = searchTerms({
    title: 'Microsoft Teams: Breakout rooms on Android',
    products: ['Microsoft Teams'],
  });

  it('Learn: docs and training only, no landing pages, no other hosts', async () => {
    const p = providersFor([
      [
        'https://learn.microsoft.com/api/search',
        {
          results: [
            {
              title: 'Breakout rooms in Teams - Microsoft Learn',
              url: 'https://learn.microsoft.com/en-us/microsoftteams/breakout-rooms#x',
              description: 'Use <b>breakout</b> rooms &amp; more.',
              category: 'Documentation',
              lastUpdatedDate: '2026-10-02T00:00:00Z',
            },
            {
              title: 'Teams admin',
              url: 'https://learn.microsoft.com/en-us/training/paths/teams',
              category: 'Training',
            },
            {
              title: 'Teams documentation',
              url: 'https://learn.microsoft.com/en-us/microsoftteams/teams-docs',
            },
            { title: 'Teams', url: 'https://learn.microsoft.com/en-us/microsoftteams/' },
            {
              title: 'MS-700',
              url: 'https://learn.microsoft.com/en-us/credentials/x/y',
              category: 'Credential',
            },
            { title: 'Evil', url: 'https://evil.example/en-us/a/b', category: 'Documentation' },
            { title: 'Plain', url: 'http://learn.microsoft.com/en-us/a/b', category: 'Documentation' },
          ],
        },
      ],
    ]);
    const hits = await p.learn.search(terms);
    expect(hits).toEqual([
      {
        url: 'https://learn.microsoft.com/en-us/microsoftteams/breakout-rooms',
        title: 'Breakout rooms in Teams',
        excerpt: 'Use breakout rooms & more.',
        kind: 'docs',
        origin: 'microsoft',
        site: 'Microsoft Learn',
        provider: 'learn',
        date: '2026-10-02',
      },
      expect.objectContaining({ kind: 'training', title: 'Teams admin' }),
    ]);
  });

  it('Learn samples: asked once per product', async () => {
    const calls: string[] = [];
    const p = providersFor(
      [
        [
          'https://learn.microsoft.com/api/contentbrowser/search/samples',
          { results: [{ title: 'Teams sample', url: '/samples/officedev/teams-sample/', summary: 'A tab' }] },
        ],
      ],
      calls,
    );
    const a = await p['learn-samples'].search(terms);
    await p['learn-samples'].search(
      searchTerms({ title: 'Teams: Town halls', products: ['Microsoft Teams'] }),
    );
    expect(calls).toHaveLength(1);
    expect(a[0]).toMatchObject({
      url: 'https://learn.microsoft.com/samples/officedev/teams-sample/',
      kind: 'sample',
      excerpt: 'A tab',
    });
  });

  it('GitHub: community repos need stars, Microsoft orgs count as Microsoft, 403 pauses it', async () => {
    const recent = '2026-06-01T00:00:00Z';
    const p = providersFor([
      [
        'https://api.github.com/search/repositories',
        {
          items: [
            {
              full_name: 'OfficeDev/teams-rooms',
              html_url: 'https://github.com/OfficeDev/teams-rooms',
              owner: { login: 'OfficeDev' },
              pushed_at: recent,
              stargazers_count: 0,
            },
            {
              full_name: 'someone/rooms',
              html_url: 'https://github.com/someone/rooms',
              owner: { login: 'someone' },
              pushed_at: recent,
              stargazers_count: 1,
            },
            {
              full_name: 'dev/breakout',
              html_url: 'https://github.com/dev/breakout',
              owner: { login: 'dev' },
              pushed_at: recent,
              stargazers_count: 12,
              language: 'TypeScript',
              description: 'Breakout <i>helper</i>',
            },
            {
              full_name: 'old/thing',
              html_url: 'https://github.com/old/thing',
              owner: { login: 'old' },
              pushed_at: '2019-01-01T00:00:00Z',
              stargazers_count: 50,
            },
          ],
        },
      ],
    ]);
    const hits = await p.github.search(terms);
    expect(hits.map((h) => [h.title, h.origin])).toEqual([
      ['OfficeDev/teams-rooms', 'microsoft'],
      ['dev/breakout', 'community'],
    ]);
    expect(hits[1]!.excerpt).toBe('Breakout helper (TypeScript, ★ 12)');

    const limited = providersFor([['https://api.github.com/', { message: 'rate limited' }, 403]]);
    expect(await limited.github.search(terms)).toEqual([]);
    expect(limited.github.exhausted()).toBe(true);
  });

  it('Stack Overflow: answered questions only, stops near the end of its quota', async () => {
    const p = providersFor([
      [
        'https://api.stackexchange.com/',
        {
          items: [
            {
              title: 'Breakout room &quot;api&quot;',
              link: 'https://stackoverflow.com/questions/1/x',
              answer_count: 2,
              is_answered: true,
              tags: ['microsoft-teams'],
              last_activity_date: 1_780_000_000,
            },
            { title: 'Unanswered', link: 'https://stackoverflow.com/questions/2/y', answer_count: 0 },
          ],
          quota_remaining: 10,
        },
      ],
    ]);
    const hits = await p.stackoverflow.search(terms);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ title: 'Breakout room "api"', kind: 'qa', origin: 'community' });
    expect(hits[0]!.excerpt).toBe('2 answers · accepted or upvoted answer · tags: microsoft-teams');
    expect(p.stackoverflow.exhausted()).toBe(true);
  });
});

describe('runResources', () => {
  const item = (id: string, title: string, over: Partial<Parameters<typeof mappedItem>[1]> = {}, at = T0) =>
    mergeItem(undefined, mappedItem(id, { title, ...over }), at, { recordAdded: false }).item;

  /** A provider that returns a fixed list for every query, and can be made to fail. */
  function fake(id: Provider['id'], hits: (title: string) => Candidate[]) {
    const state = { calls: 0, fail: false };
    const p: Provider = {
      id,
      exhausted: () => false,
      async search(t) {
        state.calls++;
        if (state.fail) throw new Error('down');
        return hits(t.phrase);
      },
    };
    return { p, state };
  }

  async function setup(items: PreviewItem[]) {
    const store = new MemoryStore();
    await store.saveItems(items);
    const resources = new FileResourcesStore();
    let clock = NOW.getTime();
    const learn = fake('learn', (phrase) => [
      cand('https://learn.microsoft.com/en-us/teams/a', `${phrase} in Teams`),
      cand('https://learn.microsoft.com/en-us/teams/a/?utm_source=x#top', `${phrase} in Teams (copy)`),
      cand('https://learn.microsoft.com/en-us/purview/b', 'Purview retention'),
      cand('https://example.test/t1', 'The item itself, about Teams'),
    ]);
    const blogs = fake('devblogs', () => [
      cand('https://devblogs.microsoft.com/teams/post', 'Teams news', {
        kind: 'article',
        site: 'Microsoft DevBlogs',
        provider: 'devblogs',
      }),
    ]);
    const opts = {
      store,
      relations: new FileRelationsStore(),
      resources,
      providers: [learn.p, blogs.p],
      embedder: async () => fakeEmbedder(),
      logger: silentLogger,
      now: () => new Date(clock),
    };
    return { store, resources, learn, blogs, opts, advance: (ms: number) => (clock += ms) };
  }

  it('collects close matches for active items only and skips the item’s own page', async () => {
    const { resources, opts } = await setup([
      item('t1', 'Teams town halls'),
      item('t2', 'Teams webinars', { stage: 'ga' }),
      item('t3', 'Teams rooms', { publishedAt: '2024-01-01T00:00:00.000Z', dates: {} }),
    ]);
    const result = await runResources(opts);
    expect(result).toMatchObject({ tracked: 1, checked: 1, withLinks: 1, pending: 0, removed: 0 });

    const set = (await resources.load())!;
    const rec = Object.values(set.items)[0]!;
    expect(rec.providers.sort()).toEqual(['devblogs', 'learn']);
    expect(rec.links.map((l) => l.url)).toEqual([
      'https://learn.microsoft.com/en-us/teams/a',
      'https://devblogs.microsoft.com/teams/post',
    ]);
    expect(rec.links[0]!.score).toBeGreaterThan(0.9);
  });

  it('skips items that are not due, keeps links of a provider that failed, and refreshes changed items', async () => {
    const { store, resources, learn, blogs, opts, advance } = await setup([item('t1', 'Teams town halls')]);
    await runResources(opts);
    expect(learn.state.calls).toBe(1);

    expect((await runResources(opts)).checked).toBe(0);
    expect(learn.state.calls).toBe(1);

    advance(8 * DAY);
    blogs.state.fail = true;
    const third = await runResources(opts);
    expect(third.checked).toBe(1);
    const rec = Object.values((await resources.load())!.items)[0]!;
    expect(rec.links.some((l) => l.provider === 'devblogs')).toBe(true);
    // The failed provider still counts as searched before, so it isn't retried until the next refresh.
    expect(rec.providers.sort()).toEqual(['devblogs', 'learn']);

    await store.saveItems([item('t1', 'Teams town halls for 100,000', {}, '2026-12-14T00:00:00.000Z')]);
    expect((await runResources(opts)).checked).toBe(1);
  });

  it('removes items that left the scope, honours forced ids and the limit', async () => {
    const { store, resources, learn, opts } = await setup([
      item('t1', 'Teams town halls'),
      item('t2', 'Teams webinars'),
    ]);
    expect((await runResources({ ...opts, limit: 1 })).pending).toBe(1);
    await runResources(opts);
    const id = Object.keys((await resources.load())!.items)[0]!;

    const calls = learn.state.calls;
    expect((await runResources({ ...opts, ids: [id] })).checked).toBe(1);
    expect(learn.state.calls).toBe(calls + 1);

    await store.saveItems([item('t2', 'Teams webinars', { stage: 'ga' }, '2026-12-03T00:00:00.000Z')]);
    expect((await runResources(opts)).removed).toBe(1);
    expect(Object.keys((await resources.load())!.items)).toHaveLength(1);
  });

  it('is due when a provider was never asked, and sooner when nothing was found', () => {
    const summary = { lastModified: T0 } as Parameters<typeof isDue>[0];
    const rec: ItemResources = {
      id: 'x',
      checkedAt: NOW.toISOString(),
      version: T0,
      providers: ['learn'],
      links: [],
    };
    expect(isDue(summary, rec, ['learn'], NOW)).toBe(false);
    expect(isDue(summary, rec, ['learn', 'github'], NOW)).toBe(true);
    expect(isDue(summary, rec, ['learn'], new Date(NOW.getTime() + 4 * DAY))).toBe(true);
    const withLinks = { ...rec, links: [link()] };
    expect(isDue(summary, withLinks, ['learn'], new Date(NOW.getTime() + 4 * DAY))).toBe(false);
    expect(isDue(summary, withLinks, ['learn'], new Date(NOW.getTime() + 8 * DAY))).toBe(true);
  });
});

describe('describeResources and the endpoint', () => {
  const items = [
    mergeItem(undefined, mappedItem('a', { title: 'Teams town halls' }), T0, { recordAdded: false }).item,
    mergeItem(undefined, mappedItem('b', { title: 'Teams webinars' }), T0, { recordAdded: false }).item,
    mergeItem(undefined, mappedItem('c', { title: 'Teams old', stage: 'ga' }), T0, { recordAdded: false })
      .item,
  ];
  const [a, b, c] = items as [PreviewItem, PreviewItem, PreviewItem];
  const byId = new Map(items.map((i) => [i.id, i]));
  const graph: RelationsGraph = {
    model: MODEL_ID,
    generatedAt: T0,
    ids: [a.id, b.id, c.id],
    positions: [0, 0, 0, 1, 1, 1, 2, 2, 2],
    neighbors: [[1, 800], [0, 800], []],
  };
  const set: ResourceSet = {
    updatedAt: T0,
    items: {
      [a.id]: {
        id: a.id,
        checkedAt: T0,
        version: a.lastModified,
        providers: ['learn'],
        // Stored before the cutoff was raised: shown no more.
        links: [link({ score: 0.57 })],
      },
      [b.id]: {
        id: b.id,
        checkedAt: T0,
        version: b.lastModified,
        providers: ['learn'],
        links: [link({ url: 'https://learn.microsoft.com/en-us/teams/webinars', title: 'Webinars' })],
      },
    },
  };

  it('applies the current cutoffs and falls back to similar features', () => {
    const out = describeResources(a, set, graph, byId, '2026-12-05');
    expect(out).toMatchObject({ tracked: true, checkedAt: T0, links: [] });
    expect(out.similar).toEqual([
      {
        id: b.id,
        title: 'Teams webinars',
        score: 0.8,
        links: [expect.objectContaining({ title: 'Webinars' })],
      },
    ]);
    expect(describeResources(b, set, graph, byId, '2026-12-05').similar).toEqual([]);
    expect(describeResources(c, set, graph, byId, '2026-12-05')).toEqual({
      tracked: false,
      links: [],
      similar: [],
    });
  });

  it('serves /items/{id}/resources', async () => {
    const store = new MemoryStore();
    await store.saveItems(items);
    const resources = new FileResourcesStore();
    await resources.save(set);
    const api = createApiService(store, { resources, cacheTtlMs: 0, now: () => NOW });
    const res = await api.resources(b.id);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ tracked: true, links: [{ title: 'Webinars' }] });
    expect((await api.resources('nope')).status).toBe(404);
    // The index for the filter counts: shown links only, reduced to kind, site and origin.
    expect((await api.resourceIndex()).body).toEqual({
      updatedAt: T0,
      items: { [b.id]: [['docs', 'learn.microsoft.com', 1]] },
    });
    expect((await api.resources('0123456789abcdef')).status).toBe(404);
  });
});
