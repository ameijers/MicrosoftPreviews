// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  toSummary,
  type ChangeEvent,
  type ItemSummary,
  type PreviewItem,
  type SourceId,
  type SourceState,
} from '@radar/shared';
import type { ChangeQuery, ItemStore, SnapshotStore } from './types.js';

interface FileShape {
  items: PreviewItem[];
  changes: ChangeEvent[];
  states: SourceState[];
}

/** How many change events the memory store keeps. */
const MAX_CHANGES = 20_000;

/**
 * In-memory store for local development and tests (`STORAGE_MODE=memory`).
 * With a file path it loads on init and writes the whole state on flush, so data survives restarts.
 */
export class MemoryStore implements ItemStore {
  readonly kind = 'memory' as const;
  private items = new Map<string, PreviewItem>();
  private changes: ChangeEvent[] = [];
  private states = new Map<SourceId, SourceState>();
  private version = 0;
  private dirty = false;

  constructor(private readonly filePath?: string) {}

  async init(): Promise<void> {
    if (!this.filePath || !existsSync(this.filePath)) return;
    const data = JSON.parse(readFileSync(this.filePath, 'utf8')) as FileShape;
    this.items = new Map(data.items.map((i) => [i.id, i]));
    this.changes = data.changes ?? [];
    this.states = new Map((data.states ?? []).map((s) => [s.id, s]));
    this.version++;
  }

  async loadSource(source: SourceId): Promise<PreviewItem[]> {
    return [...this.items.values()].filter((i) => i.source === source).map((i) => structuredClone(i));
  }

  async loadSummaries(): Promise<ItemSummary[]> {
    return [...this.items.values()].filter((i) => !i.removedAt).map(toSummary);
  }

  async getItem(id: string): Promise<PreviewItem | undefined> {
    const item = this.items.get(id);
    return item && structuredClone(item);
  }

  async saveItems(items: PreviewItem[]): Promise<void> {
    for (const item of items) this.items.set(item.id, structuredClone(item));
    if (items.length) this.touch();
  }

  async addChanges(changes: ChangeEvent[]): Promise<void> {
    // Upsert semantics, like Cosmos: an event with a known id replaces the old one.
    const ids = new Set(changes.map((c) => c.id));
    this.changes = this.changes.filter((c) => !ids.has(c.id));
    this.changes.push(...changes);
    this.changes.sort((a, b) => b.at.localeCompare(a.at));
    this.changes.length = Math.min(this.changes.length, MAX_CHANGES);
    if (changes.length) this.touch();
  }

  async listChanges(q: ChangeQuery): Promise<ChangeEvent[]> {
    return this.changes
      .filter((c) => (!q.since || c.at >= q.since) && (!q.types || q.types.includes(c.type)))
      .slice(0, q.limit ?? 200);
  }

  async getSourceState(source: SourceId): Promise<SourceState | undefined> {
    return this.states.get(source);
  }

  async listSourceStates(): Promise<SourceState[]> {
    return [...this.states.values()];
  }

  async setSourceState(state: SourceState): Promise<void> {
    this.states.set(state.id, state);
    this.dirty = true;
  }

  async getVersion(): Promise<string> {
    return String(this.version);
  }

  async flush(): Promise<void> {
    if (!this.filePath || !this.dirty) return;
    mkdirSync(dirname(this.filePath), { recursive: true });
    const data: FileShape = {
      items: [...this.items.values()],
      changes: this.changes,
      states: [...this.states.values()],
    };
    // Write then rename, so a crash mid-write never leaves a half-written file.
    const tmp = `${this.filePath}.tmp`;
    writeFileSync(tmp, JSON.stringify(data));
    renameSync(tmp, this.filePath);
    this.dirty = false;
  }

  private touch() {
    this.version++;
    this.dirty = true;
  }
}

/** Keeps snapshots in memory (tests), or writes them under a directory (local dev). */
export class FileSnapshotStore implements SnapshotStore {
  readonly saved: { path: string; raw: unknown }[] = [];
  constructor(private readonly dir?: string) {}

  async save(source: SourceId, fetchedAt: string, raw: unknown, full: boolean): Promise<string> {
    const path = snapshotPath(source, fetchedAt, full);
    if (this.dir) {
      const file = join(this.dir, path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, typeof raw === 'string' ? raw : JSON.stringify(raw));
    } else {
      this.saved.push({ path, raw });
      if (this.saved.length > 20) this.saved.shift();
    }
    return path;
  }
}

/** `m365/2026/12/05/2026-12-05T12-00-00Z-full.json` */
export function snapshotPath(source: SourceId, fetchedAt: string, full: boolean): string {
  const [date] = fetchedAt.split('T');
  const [y, m, d] = (date ?? '').split('-');
  const stamp = fetchedAt.replace(/:/g, '-').replace(/\.\d+/, '');
  return `${source}/${y}/${m}/${d}/${stamp}-${full ? 'full' : 'incremental'}.json`;
}
