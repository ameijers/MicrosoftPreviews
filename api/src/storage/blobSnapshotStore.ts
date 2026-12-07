// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { gzipSync } from 'node:zlib';
import { BlobServiceClient, type ContainerClient } from '@azure/storage-blob';
import type { TokenCredential } from '@azure/identity';
import type { SourceId } from '@radar/shared';
import { snapshotPath } from './memoryStore.js';
import type { SnapshotStore } from './types.js';

/** Raw snapshots in Blob Storage (gzipped JSON), authenticated with managed identity. */
export class BlobSnapshotStore implements SnapshotStore {
  private readonly container: ContainerClient;

  constructor(accountUrl: string, containerName: string, credential: TokenCredential) {
    this.container = new BlobServiceClient(accountUrl, credential).getContainerClient(containerName);
  }

  async save(source: SourceId, fetchedAt: string, raw: unknown, full: boolean): Promise<string> {
    const path = `${snapshotPath(source, fetchedAt, full)}.gz`;
    const body = gzipSync(typeof raw === 'string' ? raw : JSON.stringify(raw));
    await this.container.getBlockBlobClient(path).uploadData(body, {
      blobHTTPHeaders: { blobContentType: 'application/json', blobContentEncoding: 'gzip' },
    });
    return path;
  }
}
