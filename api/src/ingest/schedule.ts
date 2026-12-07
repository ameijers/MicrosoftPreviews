// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.

/** When ingestTimer runs: every 6 hours at minute 7 (00:07, 06:07, 12:07, 18:07 UTC). */
export const INGEST_SCHEDULE = '0 7 */6 * * *';

/** How long after its time a scheduled run may start (the host can be a little late). */
const TICK_WINDOW_MS = 5 * 60_000;

/**
 * True when ingestTimer was started by hand rather than by its schedule. The Functions host gives a run
 * started by hand (the portal's Test/Run, or POST /admin/functions/ingestTimer) the same timer data as a
 * scheduled one, so the start time tells them apart: scheduled runs start within a few minutes after
 * minute 7 of hours 0, 6, 12 and 18 UTC, or are marked past due when the host was down at that time.
 */
export function startedByHand(now: Date, isPastDue = false): boolean {
  if (isPastDue) return false;
  const tick = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
    Math.floor(now.getUTCHours() / 6) * 6,
    7,
  );
  const since = now.getTime() - tick;
  return !(since >= 0 && since < TICK_WINDOW_MS);
}
