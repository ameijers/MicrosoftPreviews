// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { BlobServiceClient, type ContainerClient } from '@azure/storage-blob';
import type { TokenCredential } from '@azure/identity';
import type { RelationsGraph, TopicsFile } from '@radar/shared';

/**
 * Item vectors, quantised to int8 (×127 of a unit vector), with the item version each was made from
 * (`lastModified`), so only new or changed items are embedded again.
 */
export interface VectorSet {
  model: string;
  dims: number;
  ids: string[];
  versions: string[];
  /** ids.length × dims values. */
  data: Int8Array;
}

export interface RelationsStore {
  loadVectors(): Promise<VectorSet | undefined>;
  saveVectors(v: VectorSet): Promise<void>;
  loadGraph(): Promise<RelationsGraph | undefined>;
  saveGraph(g: RelationsGraph): Promise<void>;
  loadTopics(): Promise<TopicsFile | undefined>;
  saveTopics(t: TopicsFile): Promise<void>;
}

interface VectorIndex {
  model: string;
  dims: number;
  ids: string[];
  versions: string[];
}

const split = (v: VectorSet): [VectorIndex, Buffer] => [
  { model: v.model, dims: v.dims, ids: v.ids, versions: v.versions },
  Buffer.from(v.data.buffer, v.data.byteOffset, v.data.byteLength),
];

const join2 = (index: VectorIndex, bin: Buffer): VectorSet => ({
  ...index,
  data: new Int8Array(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength)),
});

/** Local files under `dir` (`.data/relations`), or memory only when no directory is given. */
export class FileRelationsStore implements RelationsStore {
  private vectors?: VectorSet;
  private graph?: RelationsGraph;
  private topics?: TopicsFile;

  constructor(private readonly dir?: string) {}

  private async read(name: string): Promise<Buffer | undefined> {
    if (!this.dir) return undefined;
    return readFile(join(this.dir, name)).catch(() => undefined);
  }

  private async write(name: string, body: Buffer | string): Promise<void> {
    if (!this.dir) return;
    await mkdir(this.dir, { recursive: true });
    await writeFile(join(this.dir, name), body);
  }

  async loadVectors() {
    if (this.vectors) return this.vectors;
    const [index, bin] = await Promise.all([this.read('vectors.json'), this.read('vectors.bin')]);
    if (index && bin) this.vectors = join2(JSON.parse(index.toString('utf8')) as VectorIndex, bin);
    return this.vectors;
  }

  async saveVectors(v: VectorSet) {
    this.vectors = v;
    const [index, bin] = split(v);
    await this.write('vectors.json', JSON.stringify(index));
    await this.write('vectors.bin', bin);
  }

  async loadGraph() {
    if (this.graph) return this.graph;
    const body = await this.read('graph.json');
    if (body) this.graph = JSON.parse(body.toString('utf8')) as RelationsGraph;
    return this.graph;
  }

  async saveGraph(g: RelationsGraph) {
    this.graph = g;
    await this.write('graph.json', JSON.stringify(g));
  }

  async loadTopics() {
    if (this.topics) return this.topics;
    const body = await this.read('topics.json');
    if (body) this.topics = JSON.parse(body.toString('utf8')) as TopicsFile;
    return this.topics;
  }

  async saveTopics(t: TopicsFile) {
    this.topics = t;
    await this.write('topics.json', JSON.stringify(t));
  }
}

/** Blob Storage, authenticated with managed identity (the Functions app already has blob data access). */
export class BlobRelationsStore implements RelationsStore {
  private readonly container: ContainerClient;

  constructor(accountUrl: string, containerName: string, credential: TokenCredential) {
    this.container = new BlobServiceClient(accountUrl, credential).getContainerClient(containerName);
  }

  private async read(name: string): Promise<Buffer | undefined> {
    try {
      return gunzipSync(await this.container.getBlockBlobClient(name).downloadToBuffer());
    } catch (e) {
      if ((e as { statusCode?: number }).statusCode === 404) return undefined;
      throw e;
    }
  }

  private async write(name: string, body: Buffer | string, type: string): Promise<void> {
    await this.container.getBlockBlobClient(name).uploadData(gzipSync(body), {
      blobHTTPHeaders: { blobContentType: type },
    });
  }

  async loadVectors() {
    const [index, bin] = await Promise.all([this.read('vectors.json.gz'), this.read('vectors.bin.gz')]);
    return index && bin ? join2(JSON.parse(index.toString('utf8')) as VectorIndex, bin) : undefined;
  }

  async saveVectors(v: VectorSet) {
    const [index, bin] = split(v);
    await this.write('vectors.json.gz', JSON.stringify(index), 'application/json');
    await this.write('vectors.bin.gz', bin, 'application/octet-stream');
  }

  async loadGraph() {
    const body = await this.read('graph.json.gz');
    return body ? (JSON.parse(body.toString('utf8')) as RelationsGraph) : undefined;
  }

  async saveGraph(g: RelationsGraph) {
    await this.write('graph.json.gz', JSON.stringify(g), 'application/json');
  }

  async loadTopics() {
    const body = await this.read('topics.json.gz');
    return body ? (JSON.parse(body.toString('utf8')) as TopicsFile) : undefined;
  }

  async saveTopics(t: TopicsFile) {
    await this.write('topics.json.gz', JSON.stringify(t), 'application/json');
  }
}
