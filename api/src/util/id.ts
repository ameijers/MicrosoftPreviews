// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { createHash } from 'node:crypto';
import type { SourceId } from '@radar/shared';

/** Stable item id: first 16 hex characters of sha256("<source>:<sourceId>"). */
export function itemId(source: SourceId, sourceId: string): string {
  return createHash('sha256').update(`${source}:${sourceId}`).digest('hex').slice(0, 16);
}
