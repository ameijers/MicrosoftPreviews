// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import { startedByHand } from '../src/ingest/schedule.js';

describe('startedByHand', () => {
  it('treats runs just after minute 7 of every 6th hour as scheduled', () => {
    expect(startedByHand(new Date('2026-12-07T18:07:00Z'))).toBe(false);
    expect(startedByHand(new Date('2026-12-08T00:07:02Z'))).toBe(false);
    expect(startedByHand(new Date('2026-12-08T06:10:59Z'))).toBe(false);
  });

  it('treats runs at any other time as started by hand, unless the host says they are past due', () => {
    expect(startedByHand(new Date('2026-12-07T20:57:07Z'))).toBe(true);
    expect(startedByHand(new Date('2026-12-07T18:06:59Z'))).toBe(true);
    expect(startedByHand(new Date('2026-12-07T18:13:00Z'))).toBe(true);
    expect(startedByHand(new Date('2026-12-07T07:07:00Z'))).toBe(true);
    expect(startedByHand(new Date('2026-12-07T20:57:07Z'), true)).toBe(false);
  });
});
