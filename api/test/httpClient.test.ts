// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import { createHttpClient, DEFAULT_USER_AGENT, HttpError, parseRetryAfter } from '../src/http/httpClient.js';

type Step = { status: number; body?: string; headers?: Record<string, string> } | Error;

function fakeFetch(steps: Step[]) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const impl = (async (url: string, init?: RequestInit) => {
    calls.push({ url, ...(init ? { init } : {}) });
    const step = steps[Math.min(calls.length - 1, steps.length - 1)]!;
    if (step instanceof Error) throw step;
    return new Response(step.body ?? '', { status: step.status, headers: step.headers });
  }) as unknown as typeof fetch;
  return { impl, calls };
}

function client(steps: Step[], extra: Parameters<typeof createHttpClient>[0] = {}) {
  const f = fakeFetch(steps);
  const sleeps: number[] = [];
  const c = createHttpClient({
    fetchImpl: f.impl,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    random: () => 0,
    ...extra,
  });
  return { c, calls: f.calls, sleeps };
}

describe('httpClient', () => {
  it('sends the custom User-Agent', async () => {
    const { c, calls } = client([{ status: 200, body: '[]' }]);
    await c.getJson('https://example.test/a');
    expect((calls[0]!.init!.headers as Record<string, string>)['User-Agent']).toBe(DEFAULT_USER_AGENT);
  });

  it('retries 5xx with exponential backoff, then succeeds', async () => {
    const { c, calls, sleeps } = client([
      { status: 503 },
      { status: 502 },
      { status: 200, body: '{"ok":true}' },
    ]);
    expect(await c.getJson('https://example.test/a')).toEqual({ ok: true });
    expect(calls).toHaveLength(3);
    expect(sleeps).toEqual([1000, 2000]);
  });

  it('honours Retry-After on 429', async () => {
    const { c, sleeps } = client([
      { status: 429, headers: { 'Retry-After': '7' } },
      { status: 200, body: '1' },
    ]);
    await c.getJson('https://example.test/a');
    expect(sleeps).toEqual([7000]);
  });

  it('caps waits at maxDelayMs', async () => {
    const { c, sleeps } = client(
      [
        { status: 429, headers: { 'Retry-After': '3600' } },
        { status: 200, body: '1' },
      ],
      {
        maxDelayMs: 30_000,
      },
    );
    await c.getJson('https://example.test/a');
    expect(sleeps).toEqual([30_000]);
  });

  it('retries network errors', async () => {
    const { c, calls } = client([new TypeError('fetch failed'), { status: 200, body: '1' }]);
    await c.getJson('https://example.test/a');
    expect(calls).toHaveLength(2);
  });

  it('does not retry 4xx (other than 408/429)', async () => {
    const { c, calls } = client([{ status: 404 }]);
    await expect(c.getText('https://example.test/a')).rejects.toBeInstanceOf(HttpError);
    expect(calls).toHaveLength(1);
  });

  it('gives up after the configured retries', async () => {
    const { c, calls } = client([{ status: 500 }], { retries: 2 });
    await expect(c.getText('https://example.test/a')).rejects.toThrow(/HTTP 500/);
    expect(calls).toHaveLength(3);
  });

  it('strips a BOM and reports invalid JSON clearly', async () => {
    const ok = client([{ status: 200, body: '\ufeff{"a":1}' }]);
    expect(await ok.c.getJson('https://example.test/a')).toEqual({ a: 1 });
    const bad = client([{ status: 200, body: '<html>' }]);
    await expect(bad.c.getJson('https://example.test/a')).rejects.toThrow(/Invalid JSON/);
  });

  it('parses Retry-After as seconds or an HTTP date', () => {
    const now = Date.parse('2026-12-05T12:00:00Z');
    expect(parseRetryAfter('120', now)).toBe(120_000);
    expect(parseRetryAfter('Sat, 05 Dec 2026 12:00:30 GMT', now)).toBe(30_000);
    expect(parseRetryAfter('nonsense', now)).toBeUndefined();
    expect(parseRetryAfter(null, now)).toBeUndefined();
  });
});
