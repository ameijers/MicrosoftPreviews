// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { gzipSync } from 'node:zlib';
import type { ApiResponse } from './service.js';

/** Serialises an ApiResponse as JSON, gzipped when the client accepts it and the body is large enough. */
export function encodeResponse(
  res: ApiResponse,
  acceptEncoding: string | null | undefined,
): { status: number; headers: Record<string, string>; body: Buffer } {
  const json = Buffer.from(JSON.stringify(res.body));
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    ...res.headers,
  };
  if (json.length > 1024 && /\bgzip\b/.test(acceptEncoding ?? '')) {
    headers['Content-Encoding'] = 'gzip';
    headers['Vary'] = 'Accept-Encoding';
    return { status: res.status, headers, body: gzipSync(json) };
  }
  return { status: res.status, headers, body: json };
}
