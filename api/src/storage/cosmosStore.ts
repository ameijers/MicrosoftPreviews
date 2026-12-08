// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { CosmosClient, type Container, type JSONObject, type OperationInput } from '@azure/cosmos';
import type { TokenCredential } from '@azure/identity';
import {
  areasOf,
  type ChangeEvent,
  type ItemSummary,
  type PreviewItem,
  type SourceId,
  type SourceState,
} from '@radar/shared';
import type { Logger } from '../adapters/types.js';
import type { ChangeQuery, ItemStore } from './types.js';

export interface CosmosStoreOptions {
  endpoint: string;
  database: string;
  /** Managed identity / developer credential (production). */
  credential?: TokenCredential;
  /** Only for the local emulator, whose key is public. Never set in Azure. */
  key?: string;
  logger?: Logger;
}

/** Cosmos system properties stripped on read. */
const SYSTEM = ['_rid', '_self', '_etag', '_attachments', '_ts', '_lsn'];
const strip = <T>(doc: T): T => {
  const copy = { ...doc } as Record<string, unknown>;
  for (const k of SYSTEM) delete copy[k];
  return copy as T;
};

const BULK_CHUNK = 100;
const VERSION_ID = '_version';

/**
 * Cosmos DB (NoSQL, serverless) store.
 * Containers (created by Bicep; created here only when using the emulator key):
 * - `items`   partition key `/productFamily`
 * - `changes` partition key `/productFamily`, TTL set by Bicep
 * - `state`   partition key `/id` (source states and the data version marker)
 */
export class CosmosStore implements ItemStore {
  readonly kind = 'cosmos' as const;
  private readonly client: CosmosClient;
  private items!: Container;
  private changes!: Container;
  private state!: Container;

  constructor(private readonly opts: CosmosStoreOptions) {
    if (!opts.credential && !opts.key)
      throw new Error('CosmosStore needs a credential (or the emulator key)');
    this.client = new CosmosClient({
      endpoint: opts.endpoint,
      ...(opts.key ? { key: opts.key } : { aadCredentials: opts.credential }),
    });
  }

  async init(): Promise<void> {
    if (this.opts.key) {
      // Emulator: data-plane RBAC can't create resources, but key auth can.
      const { database } = await this.client.databases.createIfNotExists({ id: this.opts.database });
      await database.containers.createIfNotExists({ id: 'items', partitionKey: '/productFamily' });
      await database.containers.createIfNotExists({ id: 'changes', partitionKey: '/productFamily' });
      await database.containers.createIfNotExists({ id: 'state', partitionKey: '/id' });
    }
    const db = this.client.database(this.opts.database);
    this.items = db.container('items');
    this.changes = db.container('changes');
    this.state = db.container('state');
  }

  async loadSource(source: SourceId): Promise<PreviewItem[]> {
    const { resources } = await this.items.items
      .query<PreviewItem>({
        query: 'SELECT * FROM c WHERE c.source = @s',
        parameters: [{ name: '@s', value: source }],
      })
      .fetchAll();
    return resources.map(strip);
  }

  async loadSummaries(): Promise<ItemSummary[]> {
    const { resources } = await this.items.items
      .query<ItemSummary & { summary?: string }>(
        `SELECT c.id, c.source, c.sourceUrl, c.kind, c.title, c.productFamily, c.products, c.stage, c.dates,
                c.clouds, c.tags, c.howToAccess.method AS accessMethod, c.publishedAt, c.lastModified, c.summary
         FROM c WHERE NOT IS_DEFINED(c.removedAt)`,
      )
      .fetchAll();
    // The summary is read only to find the areas; it isn't part of the summary sent to the browser.
    return resources.map(({ summary, ...s }) => {
      const areas = areasOf({ ...s, ...(summary ? { summary } : {}) });
      return areas.length ? { ...s, areas } : s;
    });
  }

  async getItem(id: string): Promise<PreviewItem | undefined> {
    const { resources } = await this.items.items
      .query<PreviewItem>({
        query: 'SELECT * FROM c WHERE c.id = @id',
        parameters: [{ name: '@id', value: id }],
      })
      .fetchAll();
    return resources[0] && strip(resources[0]);
  }

  async saveItems(items: PreviewItem[], previousFamily?: Map<string, string>): Promise<void> {
    const ops: OperationInput[] = [];
    for (const [id, family] of previousFamily ?? []) {
      ops.push({ operationType: 'Delete', id, partitionKey: family });
    }
    for (const item of items) {
      ops.push({
        operationType: 'Upsert',
        partitionKey: item.productFamily,
        resourceBody: item as unknown as JSONObject,
      });
    }
    await this.bulk(this.items, ops);
    if (items.length) await this.bumpVersion();
  }

  async addChanges(changes: ChangeEvent[]): Promise<void> {
    await this.bulk(
      this.changes,
      changes.map((c) => ({
        operationType: 'Upsert',
        partitionKey: c.productFamily,
        resourceBody: c as unknown as JSONObject,
      })),
    );
  }

  async listChanges(q: ChangeQuery): Promise<ChangeEvent[]> {
    const where: string[] = [];
    const parameters: { name: string; value: string | number | string[] }[] = [
      { name: '@limit', value: q.limit ?? 200 },
    ];
    if (q.since) {
      where.push('c.at >= @since');
      parameters.push({ name: '@since', value: q.since });
    }
    if (q.types?.length) {
      where.push('ARRAY_CONTAINS(@types, c.type)');
      parameters.push({ name: '@types', value: q.types });
    }
    const query = `SELECT TOP @limit * FROM c ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY c.at DESC`;
    const { resources } = await this.changes.items.query<ChangeEvent>({ query, parameters }).fetchAll();
    return resources.map(strip);
  }

  async getSourceState(source: SourceId): Promise<SourceState | undefined> {
    try {
      const { resource } = await this.state.item(source, source).read<SourceState>();
      return resource && strip(resource);
    } catch (e) {
      if ((e as { code?: number }).code === 404) return undefined;
      throw e;
    }
  }

  async listSourceStates(): Promise<SourceState[]> {
    const { resources } = await this.state.items
      .query<SourceState>({
        query: 'SELECT * FROM c WHERE c.id != @v',
        parameters: [{ name: '@v', value: VERSION_ID }],
      })
      .fetchAll();
    return resources.map(strip);
  }

  async setSourceState(state: SourceState): Promise<void> {
    await this.state.items.upsert({ ...state });
  }

  async getVersion(): Promise<string> {
    try {
      const { resource } = await this.state.item(VERSION_ID, VERSION_ID).read<{ value: string }>();
      return resource?.value ?? '0';
    } catch (e) {
      if ((e as { code?: number }).code === 404) return '0';
      throw e;
    }
  }

  async flush(): Promise<void> {}

  private async bumpVersion() {
    await this.state.items.upsert({ id: VERSION_ID, value: new Date().toISOString() });
  }

  private async bulk(container: Container, ops: OperationInput[]) {
    for (let i = 0; i < ops.length; i += BULK_CHUNK) {
      const results = await container.items.executeBulkOperations(ops.slice(i, i + BULK_CHUNK));
      const failed = results.filter(
        (r) => r.error || (r.response && r.response.statusCode >= 400 && r.response.statusCode !== 404),
      );
      if (failed.length) {
        this.opts.logger?.error('cosmos bulk operations failed', {
          container: container.id,
          failed: failed.length,
          first: failed[0]?.error?.message ?? failed[0]?.response?.statusCode,
        });
        throw new Error(`${failed.length} Cosmos bulk operations failed in ${container.id}`);
      }
    }
  }
}
