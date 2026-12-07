// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
/**
 * A small, polite HTTP client for fetching public Microsoft sources:
 * custom User-Agent, timeouts, retries with exponential backoff + jitter, and Retry-After support.
 */

export const DEFAULT_USER_AGENT =
  'MicrosoftPreviewRadar/0.1 (+https://github.com/appzinside/microsoft-preview-radar)';

export interface HttpClientOptions {
  userAgent?: string;
  /** Retries after the first attempt. */
  retries?: number;
  baseDelayMs?: number;
  /** Upper bound for any single wait, including server-requested Retry-After. */
  maxDelayMs?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  /** Called before each retry; useful for logging. */
  onRetry?: (info: { url: string; attempt: number; delayMs: number; reason: string }) => void;
}

export interface HttpResponse {
  url: string;
  status: number;
  headers: Headers;
  text: string;
}

export interface HttpClient {
  getText(url: string, init?: { headers?: Record<string, string> }): Promise<HttpResponse>;
  getJson<T>(url: string, init?: { headers?: Record<string, string> }): Promise<T>;
  /** Pause between requests to the same source (politeness delay). */
  pause(ms: number): Promise<void>;
}

export class HttpError extends Error {
  constructor(
    message: string,
    readonly url: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Parses Retry-After (seconds or HTTP date) into milliseconds. */
export function parseRetryAfter(value: string | null, now = Date.now()): number | undefined {
  if (!value) return undefined;
  const secs = Number(value);
  if (Number.isFinite(secs)) return Math.max(0, secs * 1000);
  const at = Date.parse(value);
  return Number.isNaN(at) ? undefined : Math.max(0, at - now);
}

const isRetryableStatus = (s: number) => s === 408 || s === 429 || s >= 500;

export function createHttpClient(opts: HttpClientOptions = {}): HttpClient {
  const {
    userAgent = DEFAULT_USER_AGENT,
    retries = 3,
    baseDelayMs = 1000,
    maxDelayMs = 60_000,
    timeoutMs = 60_000,
    fetchImpl = fetch,
    sleep = defaultSleep,
    random = Math.random,
    onRetry,
  } = opts;

  async function getText(url: string, init?: { headers?: Record<string, string> }): Promise<HttpResponse> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      let retryAfterMs: number | undefined;
      let reason: string;
      try {
        const res = await fetchImpl(url, {
          headers: {
            'User-Agent': userAgent,
            Accept: 'application/json, text/html, application/xml;q=0.9, */*;q=0.8',
            ...init?.headers,
          },
          signal: AbortSignal.timeout(timeoutMs),
          redirect: 'follow',
        });
        if (res.ok) {
          return { url: res.url || url, status: res.status, headers: res.headers, text: await res.text() };
        }
        // Drain the body so the connection can be reused.
        await res.text().catch(() => undefined);
        lastError = new HttpError(`HTTP ${res.status} for ${url}`, url, res.status);
        if (!isRetryableStatus(res.status)) throw lastError;
        retryAfterMs = parseRetryAfter(res.headers.get('retry-after'));
        reason = `HTTP ${res.status}`;
      } catch (err) {
        if (err instanceof HttpError && err.status !== undefined && !isRetryableStatus(err.status)) throw err;
        lastError = err;
        reason = err instanceof Error ? err.message : String(err);
      }
      if (attempt === retries) break;
      const backoff = baseDelayMs * 2 ** attempt;
      const jitter = backoff * 0.5 * random();
      const delayMs = Math.min(maxDelayMs, retryAfterMs ?? backoff + jitter);
      onRetry?.({ url, attempt: attempt + 1, delayMs, reason });
      await sleep(delayMs);
    }
    throw lastError instanceof Error ? lastError : new HttpError(String(lastError), url);
  }

  return {
    getText,
    async getJson<T>(url: string, init?: { headers?: Record<string, string> }) {
      const res = await getText(url, init);
      try {
        return JSON.parse(res.text.replace(/^\ufeff/, '')) as T;
      } catch (e) {
        throw new HttpError(`Invalid JSON from ${url}: ${(e as Error).message}`, url, res.status);
      }
    },
    pause: sleep,
  };
}
