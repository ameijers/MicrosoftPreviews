// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { BlobServiceClient, type ContainerClient } from '@azure/storage-blob';
import type { TokenCredential } from '@azure/identity';
import type { ItemResources } from '@radar/shared';

/** Every tracked item's links, kept as one document (a few MB at most). */
export interface ResourceSet {
  updatedAt: string;
  items: Record<string, ItemResources>;
}

export interface ResourcesStore {
  load(): Promise<ResourceSet | undefined>;
  save(set: ResourceSet): Promise<void>;
}

/** `.data/resources/resources.json` locally, or memory only when no directory is given. */
export class FileResourcesStore implements ResourcesStore {
  private set?: ResourceSet;

  constructor(private readonly dir?: string) {}

  async load() {
    if (this.set || !this.dir) return this.set;
    const body = await readFile(join(this.dir, 'resources.json'), 'utf8').catch(() => undefined);
    if (body) this.set = JSON.parse(body) as ResourceSet;
    return this.set;
  }

  async save(set: ResourceSet) {
    this.set = set;
    if (!this.dir) return;
    await mkdir(this.dir, { recursive: true });
    await writeFile(join(this.dir, 'resources.json'), JSON.stringify(set));
  }
}

/** Blob Storage with managed identity, gzipped. */
export class BlobResourcesStore implements ResourcesStore {
  private readonly container: ContainerClient;

  constructor(accountUrl: string, containerName: string, credential: TokenCredential) {
    this.container = new BlobServiceClient(accountUrl, credential).getContainerClient(containerName);
  }

  async load() {
    try {
      const buf = await this.container.getBlockBlobClient('resources.json.gz').downloadToBuffer();
      return JSON.parse(gunzipSync(buf).toString('utf8')) as ResourceSet;
    } catch (e) {
      if ((e as { statusCode?: number }).statusCode === 404) return undefined;
      throw e;
    }
  }

  async save(set: ResourceSet) {
    await this.container.getBlockBlobClient('resources.json.gz').uploadData(gzipSync(JSON.stringify(set)), {
      blobHTTPHeaders: { blobContentType: 'application/json' },
    });
  }
}
