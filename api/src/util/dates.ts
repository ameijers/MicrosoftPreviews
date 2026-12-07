// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
/**
 * Normalises source timestamps to ISO-8601 UTC with millisecond precision.
 * Handles "2026-12-04T23:55:00" (M365: no zone, treated as UTC) and
 * "2026-12-03T17:00:34.3366848Z" (Azure: 7 fractional digits).
 */
export function normalizeTimestamp(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  let s = raw.trim().replace(/(\.\d{3})\d+/, '$1');
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(s)) s += 'Z';
  const t = Date.parse(s);
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}

/** Formats a Date for an OData `$filter` comparison (second precision, UTC). */
export function odataDateTime(d: Date | string): string {
  return new Date(d).toISOString().replace(/\.\d{3}Z$/, 'Z');
}
