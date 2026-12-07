// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import type { ResourceKind, ResourceOrigin, ResourceProviderId } from '@radar/shared';
import type { Logger } from '../adapters/types.js';
import { HttpError, type HttpClient } from '../http/httpClient.js';
import { withProduct, type SearchTerms } from './query.js';
import { tidyExcerpt } from './select.js';

/** A search hit before it is scored against the feature. */
export interface Candidate {
  url: string;
  title: string;
  excerpt?: string;
  kind: ResourceKind;
  origin: ResourceOrigin;
  site: string;
  provider: ResourceProviderId;
  date?: string;
}

export interface Provider {
  id: ResourceProviderId;
  search(terms: SearchTerms): Promise<Candidate[]>;
  /** True when the provider hit its quota or rate limit; it is skipped until the next run. */
  exhausted(): boolean;
}

export interface ProviderContext {
  http: HttpClient;
  logger: Logger;
  /** Optional: raises GitHub's search limit from 10 to 30 requests a minute. */
  githubToken?: string;
  /** Optional, not secret: raises Stack Exchange's quota from 300 to 10,000 requests a day. */
  stackExchangeKey?: string;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  hellip: '…',
  ndash: '–',
  mdash: '—',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
};

/** HTML or text from a site → plain text of at most `max` characters, cut at a word. */
export function plainText(s: string | undefined, max = 280): string | undefined {
  if (!s) return undefined;
  const text = s
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === '#') {
        const code = e[1]?.toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ' ';
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/[\u200b\u202f\u00a0]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return undefined;
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 40)).replace(/[\s,.;:]+$/, '')}…`;
}

/** Only https links on the host a provider is expected to return. */
function safeUrl(raw: string | undefined, hosts: string[], base?: string): string | undefined {
  if (!raw) return undefined;
  try {
    const u = new URL(raw, base);
    if (u.protocol !== 'https:' || !hosts.includes(u.hostname.toLowerCase())) return undefined;
    u.hash = '';
    return u.toString();
  } catch {
    return undefined;
  }
}

const isoDate = (v: string | number | undefined) => {
  if (v === undefined) return undefined;
  const d = typeof v === 'number' ? new Date(v * 1000) : new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10);
};

/** Runs calls one at a time with at least `gapMs` between their starts. */
function pacer(gapMs: number, sleep: (ms: number) => Promise<void>, now: () => number) {
  let chain = Promise.resolve();
  let last = 0;
  return <T>(fn: () => Promise<T>): Promise<T> => {
    const run = chain.then(async () => {
      const wait = last + gapMs - now();
      if (wait > 0) await sleep(wait);
      last = now();
      return fn();
    });
    chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };
}

/** GitHub organisations run by Microsoft; anything else on GitHub counts as community. */
const MICROSOFT_ORGS = new Set(
  [
    'microsoft',
    'azure',
    'azure-samples',
    'azure-ai-foundry',
    'officedev',
    'microsoftdocs',
    'microsoftgraph',
    'microsoft-search',
    'microsoftedge',
    'microsoftlearning',
    'microsoft-copilot-studio',
    'microsoftcopilot',
    'pnp',
    'powershell',
    'dotnet',
    'sharepoint',
    'microsoft-fabric',
    'microsoftfabric',
    'powerapps-samples',
  ].map((s) => s.toLowerCase()),
);

interface LearnSearch {
  results?: {
    title?: string;
    url?: string;
    description?: string;
    category?: string;
    lastUpdatedDate?: string;
  }[];
}

interface LearnSamples {
  results?: {
    title?: string;
    url?: string;
    summary?: string;
    display_languages?: string[];
    display_products?: string[];
    last_modified?: string;
  }[];
}

interface WpPost {
  link?: string;
  date?: string;
  title?: { rendered?: string };
  excerpt?: { rendered?: string };
}

interface GitHubSearch {
  items?: {
    full_name?: string;
    html_url?: string;
    description?: string | null;
    stargazers_count?: number;
    pushed_at?: string;
    archived?: boolean;
    fork?: boolean;
    language?: string | null;
    owner?: { login?: string };
  }[];
}

interface StackSearch {
  items?: {
    title?: string;
    link?: string;
    tags?: string[];
    answer_count?: number;
    is_answered?: boolean;
    score?: number;
    last_activity_date?: number;
  }[];
  quota_remaining?: number;
  backoff?: number;
}

export function createProviders(ctx: ProviderContext): Provider[] {
  const sleep = ctx.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = ctx.now ?? Date.now;
  const enc = encodeURIComponent;

  // --- Microsoft Learn: documentation and training (semantic search on the cleaned title).
  const learnPace = pacer(1000, sleep, now);
  const learn: Provider = {
    id: 'learn',
    exhausted: () => false,
    async search(t) {
      const q = withProduct(t, t.phrase).slice(0, 200);
      const res = await learnPace(() =>
        ctx.http.getJson<LearnSearch>(
          `https://learn.microsoft.com/api/search?search=${enc(q)}&locale=en-us&%24top=12`,
        ),
      );
      const out: Candidate[] = [];
      for (const r of res.results ?? []) {
        if (r.category === 'Credential') continue;
        const url = safeUrl(r.url, ['learn.microsoft.com']);
        if (!url || !r.title) continue;
        // Landing pages ("/en-us/fabric/", "…/contact-center/", "Azure Key Vault documentation") match
        // everything and say nothing specific.
        const path = new URL(url).pathname;
        if (path.endsWith('/') || path.split('/').filter(Boolean).length <= 2) continue;
        const title = plainText(r.title, 160)!;
        if (/\b(?:documentation|help)(?: and other resources)?$/i.test(title.split(' - ')[0]!.trim()))
          continue;
        const excerpt = plainText(tidyExcerpt(title, plainText(r.description, 2000)));
        out.push({
          url,
          title: title.replace(/\s+[-|]\s+Microsoft Learn$/, ''),
          ...(excerpt ? { excerpt } : {}),
          kind: r.category === 'Training' ? 'training' : 'docs',
          origin: 'microsoft',
          site: 'Microsoft Learn',
          provider: 'learn',
          ...(isoDate(r.lastUpdatedDate) ? { date: isoDate(r.lastUpdatedDate)! } : {}),
        });
      }
      return out;
    },
  };

  // --- Microsoft Learn code samples. The browser matches every term, so it is asked per product and
  // the answer is reused for every feature of that product in this run; scoring picks the relevant ones.
  const samplesPace = pacer(1000, sleep, now);
  const samplesByTerm = new Map<string, Promise<Candidate[]>>();
  const samples: Provider = {
    id: 'learn-samples',
    exhausted: () => false,
    search(t) {
      const term = (t.productShort ?? t.keywords.slice(0, 2).join(' ')).toLowerCase();
      if (!term) return Promise.resolve([]);
      let p = samplesByTerm.get(term);
      if (!p) {
        p = samplesPace(() =>
          ctx.http.getJson<LearnSamples>(
            `https://learn.microsoft.com/api/contentbrowser/search/samples?locale=en-us&terms=${enc(term)}&%24top=30`,
          ),
        ).then((res) =>
          (res.results ?? []).flatMap((r): Candidate[] => {
            const url = safeUrl(r.url, ['learn.microsoft.com'], 'https://learn.microsoft.com/en-us/');
            if (!url || !r.title) return [];
            const langs = (r.display_languages ?? []).slice(0, 3).join(', ');
            const summary = plainText(r.summary);
            const excerpt = [summary, langs && `(${langs})`].filter(Boolean).join(' ');
            return [
              {
                url,
                title: plainText(r.title, 160)!,
                ...(excerpt ? { excerpt } : {}),
                kind: 'sample',
                origin: 'microsoft',
                site: 'Microsoft Learn samples',
                provider: 'learn-samples',
                ...(isoDate(r.last_modified) ? { date: isoDate(r.last_modified)! } : {}),
              },
            ];
          }),
        );
        samplesByTerm.set(term, p);
        p.catch(() => samplesByTerm.delete(term));
      }
      return p;
    },
  };

  // --- Microsoft DevBlogs (WordPress search across all blogs). Its robots.txt asks for 10 s between requests.
  const devblogsPace = pacer(10_000, sleep, now);
  const devblogs: Provider = {
    id: 'devblogs',
    exhausted: () => false,
    async search(t) {
      const words = withProduct(t, t.keywords.slice(0, 2).join(' ')).trim();
      if (!words) return [];
      const posts = await devblogsPace(() =>
        ctx.http.getJson<WpPost[]>(
          `https://devblogs.microsoft.com/wp-json/wp/v2/posts?search=${enc(words)}&per_page=8&_fields=title,link,excerpt,date`,
        ),
      );
      return (Array.isArray(posts) ? posts : []).flatMap((p): Candidate[] => {
        const url = safeUrl(p.link, ['devblogs.microsoft.com']);
        const title = plainText(p.title?.rendered, 160);
        if (!url || !title) return [];
        const excerpt = plainText(p.excerpt?.rendered);
        return [
          {
            url,
            title,
            ...(excerpt ? { excerpt } : {}),
            kind: 'article',
            origin: 'microsoft',
            site: 'Microsoft DevBlogs',
            provider: 'devblogs',
            ...(isoDate(p.date) ? { date: isoDate(p.date)! } : {}),
          },
        ];
      });
    },
  };

  // --- GitHub repositories (Microsoft and community code). Unauthenticated search allows 10 a minute.
  const githubPace = pacer(ctx.githubToken ? 2_500 : 6_500, sleep, now);
  let githubResetAt = 0;
  const github: Provider = {
    id: 'github',
    exhausted: () => now() < githubResetAt,
    async search(t) {
      const words = withProduct(t, t.keywords.slice(0, 3).join(' ')).trim();
      if (!words || now() < githubResetAt) return [];
      const q = `${words} in:name,description,readme fork:false archived:false`;
      const res = await githubPace(() =>
        ctx.http.getText(`https://api.github.com/search/repositories?q=${enc(q)}&per_page=10`, {
          headers: {
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            ...(ctx.githubToken ? { Authorization: `Bearer ${ctx.githubToken}` } : {}),
          },
        }),
      ).catch((e: unknown) => {
        if (e instanceof HttpError && (e.status === 403 || e.status === 429)) {
          githubResetAt = now() + 15 * 60_000;
          ctx.logger.warn('github search rate-limited; pausing it', { status: e.status });
          return undefined;
        }
        throw e;
      });
      if (!res) return [];
      if (res.headers.get('x-ratelimit-remaining') === '0') {
        const reset = Number(res.headers.get('x-ratelimit-reset'));
        githubResetAt = Number.isFinite(reset) && reset > 0 ? reset * 1000 : now() + 60_000;
      }
      const body = JSON.parse(res.text) as GitHubSearch;
      const fourYearsAgo = new Date(now() - 4 * 365 * 86_400_000).toISOString();
      return (body.items ?? []).flatMap((r): Candidate[] => {
        const url = safeUrl(r.html_url, ['github.com']);
        if (!url || !r.full_name || r.archived || r.fork) return [];
        const owner = (r.owner?.login ?? '').toLowerCase();
        const microsoft = MICROSOFT_ORGS.has(owner);
        // Little-used or long-abandoned community repositories aren't worth pointing to.
        if (!microsoft && (r.stargazers_count ?? 0) < 3) return [];
        if ((r.pushed_at ?? '') < fourYearsAgo) return [];
        const facts = [r.language, r.stargazers_count ? `★ ${r.stargazers_count}` : undefined].filter(
          Boolean,
        );
        const description = plainText(r.description ?? undefined);
        const excerpt = [description, facts.length ? `(${facts.join(', ')})` : undefined]
          .filter(Boolean)
          .join(' ');
        return [
          {
            url,
            title: r.full_name,
            ...(excerpt ? { excerpt } : {}),
            kind: 'code',
            origin: microsoft ? 'microsoft' : 'community',
            site: 'GitHub',
            provider: 'github',
            ...(isoDate(r.pushed_at) ? { date: isoDate(r.pushed_at)! } : {}),
          },
        ];
      });
    },
  };

  // --- Stack Overflow: answered community questions. 300 requests a day without a key.
  let stackBackoffUntil = 0;
  let stackQuotaLeft = Number.POSITIVE_INFINITY;
  const stackPace = pacer(1_000, sleep, now);
  const stackoverflow: Provider = {
    id: 'stackoverflow',
    exhausted: () => stackQuotaLeft < 15,
    async search(t) {
      const words = withProduct(t, t.keywords.slice(0, 3).join(' ')).trim();
      if (!words || stackQuotaLeft < 15) return [];
      const wait = stackBackoffUntil - now();
      if (wait > 0) await sleep(wait);
      const key = ctx.stackExchangeKey ? `&key=${enc(ctx.stackExchangeKey)}` : '';
      const res = await stackPace(() =>
        ctx.http.getJson<StackSearch>(
          `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&answers=1&pagesize=8&site=stackoverflow&q=${enc(words)}${key}`,
        ),
      ).catch((e: unknown) => {
        if (e instanceof HttpError && (e.status === 400 || e.status === 429 || e.status === 502)) {
          // Quota used up or throttled: stop asking for the rest of this run.
          stackQuotaLeft = 0;
          ctx.logger.warn('stack overflow quota reached; pausing it', { status: e.status });
          return undefined;
        }
        throw e;
      });
      if (!res) return [];
      if (typeof res.quota_remaining === 'number') stackQuotaLeft = res.quota_remaining;
      if (res.backoff) stackBackoffUntil = now() + res.backoff * 1000;
      return (res.items ?? []).flatMap((q): Candidate[] => {
        const url = safeUrl(q.link, ['stackoverflow.com']);
        const title = plainText(q.title, 160);
        if (!url || !title || !q.answer_count) return [];
        const tags = (q.tags ?? []).slice(0, 4).join(', ');
        const answers = `${q.answer_count} answer${q.answer_count === 1 ? '' : 's'}`;
        return [
          {
            url,
            title,
            excerpt: [
              answers,
              q.is_answered ? 'accepted or upvoted answer' : undefined,
              tags && `tags: ${tags}`,
            ]
              .filter(Boolean)
              .join(' · '),
            kind: 'qa',
            origin: 'community',
            site: 'Stack Overflow',
            provider: 'stackoverflow',
            ...(isoDate(q.last_activity_date) ? { date: isoDate(q.last_activity_date)! } : {}),
          },
        ];
      });
    },
  };

  return [learn, samples, devblogs, github, stackoverflow];
}
