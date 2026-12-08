// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
/**
 * Normalised data model shared by the API and the web app.
 * See docs/sources.md for how each source maps onto it.
 */

export type SourceId =
  | 'm365' // Microsoft Copilot Roadmap (formerly M365 / AI at Work roadmap); also carries Dynamics 365 + Power Platform
  | 'azure' // Azure Updates
  | 'fabric' // Fabric roadmap
  | 'learn' // Learn "What's new" pages
  | 'windows-insider'
  | 'github'
  | 'edge'
  | 'lifecycle' // Microsoft Lifecycle "Ending support in <year>" pages
  | 'graph' // Microsoft Graph changelog (RSS)
  | 'message-center'; // optional, tenant-specific (Graph), off by default

export type Stage =
  | 'planned' // announced / in development, nothing available to customers yet
  | 'private-preview' // limited to select customers
  | 'public-preview'
  | 'rolling-out'
  | 'ga'
  | 'retiring'
  | 'cancelled'
  | 'unknown';

export type ProductFamily =
  | 'Azure'
  | 'Microsoft 365'
  | 'Dynamics 365'
  | 'Power Platform'
  | 'Security'
  | 'Fabric'
  | 'Windows'
  | 'Developer';

export type DatePrecision = 'day' | 'month' | 'quarter' | 'half' | 'year';

/**
 * A date that is only as precise as its source.
 * `value` is the first day of the period (ISO `YYYY-MM-DD`); the period end is derived with `fuzzyDateEnd()`.
 */
export interface FuzzyDate {
  value: string;
  precision: DatePrecision;
  /** Human label, e.g. "Q2 2027", "April 2027", "4 Apr 2027". */
  label: string;
}

export interface ItemDates {
  previewStart?: FuzzyDate;
  previewEnd?: FuzzyDate;
  gaDate?: FuzzyDate;
  rolloutStart?: FuzzyDate;
  retirementDate?: FuzzyDate;
  /** Publication date of an announcement-type item (Learn, RSS) that has no planned dates. */
  announced?: FuzzyDate;
}

export type AccessMethod =
  | 'self-serve-portal'
  | 'cli-feature-flag'
  | 'tenant-setting'
  | 'targeted-release'
  | 'insider-channel'
  | 'signup-form'
  | 'contact-microsoft'
  | 'automatic'
  | 'unknown';

export interface Link {
  label: string;
  url: string;
}

export interface AccessInfo {
  method: AccessMethod;
  steps: string[];
  links: Link[];
  /** Licences, roles, regions. */
  requirements?: string[];
  /** from-source: stated by the source; rule-based: programs.json; ai-suggested: optional Azure OpenAI pass. */
  confidence: 'from-source' | 'rule-based' | 'ai-suggested' | 'unknown';
}

export interface HistoryEntry {
  at: string;
  field: string;
  from: unknown;
  to: unknown;
}

export interface PreviewItem {
  /** Stable hash of source + sourceId. */
  id: string;
  source: SourceId;
  sourceId: string;
  sourceUrl: string;
  /** The status exactly as the source expressed it (for auditing the stage mapping). */
  sourceStatus: string | null;
  /** `roadmap` items carry planned dates; `announcement` items are point-in-time posts. */
  kind: 'roadmap' | 'announcement';
  title: string;
  /** Plain text, max ~300 characters. */
  summary: string;
  /** Sanitised HTML. */
  descriptionHtml: string;
  /** "More info" links given by the source, if any (some items list several). */
  moreInfoLinks?: Link[];
  productFamily: ProductFamily;
  products: string[];
  stage: Stage;
  dates: ItemDates;
  clouds?: string[];
  platforms?: string[];
  howToAccess: AccessInfo;
  tags: string[];
  /** The source's own creation / publication timestamp (ISO, UTC). */
  publishedAt: string;
  firstSeen: string;
  lastModified: string;
  history: HistoryEntry[];
  /** Set when a full fetch no longer contains the item; cleared if it reappears. */
  removedAt?: string;
}

/** What an adapter's mapper produces; the store fills in first-seen, last-modified and history. */
export type MappedItem = Omit<PreviewItem, 'firstSeen' | 'lastModified' | 'history' | 'removedAt'>;

export type ChangeType = 'added' | 'stage' | 'date' | 'title' | 'removed' | 'restored' | 'new-product';

/** One detected change, stored separately so /api/changes and the "What's new" strip can query by time. */
export interface ChangeEvent {
  /** itemId + timestamp + field; unique. `new-product` events use `new-product:<hash of the name>`. */
  id: string;
  itemId: string;
  at: string;
  type: ChangeType;
  /** For stage/date/title changes: the field that changed, e.g. `dates.gaDate`. */
  field?: string;
  from?: unknown;
  to?: unknown;
  /** Denormalised so the strip can render without loading the item. */
  title: string;
  source: SourceId;
  productFamily: ProductFamily;
  products: string[];
  stage: Stage;
  /**
   * For `new-product` events: no product-name rule matched, so the family is the source's default.
   * A hint that `productFamily.ts` may need a new rule.
   */
  familyByFallback?: boolean;
}

/** How a source is read. */
export type CollectionMethod = 'json-api' | 'rss' | 'html' | 'graph-api';

/** One row of GET /api/sources: what a source is and how its last ingestion went. */
export interface SourceInfo {
  id: SourceId;
  label: string;
  homepage: string;
  description: string;
  method: CollectionMethod;
  /** The addresses the adapter reads. */
  endpoints: { label: string; url: string }[];
  /** False for a feature-flagged source that is switched off in this deployment. */
  enabled: boolean;
  /** True when runs fetch only what changed since the last run. */
  incremental: boolean;
  /** Items from this source currently in the radar (removed ones not counted). */
  itemCount: number;
  lastAttempt?: string;
  lastSuccess?: string;
  lastFull?: string;
  lastError?: string;
}

export interface SourcesResponse {
  /** How often the sources are checked. */
  intervalHours: number;
  /** Incremental sources get a full read this often. */
  fullSyncDays: number;
  sources: SourceInfo[];
}

/** The compact shape returned by GET /api/items (no description or history). */
export interface ItemSummary {
  id: string;
  source: SourceId;
  sourceUrl: string;
  kind: PreviewItem['kind'];
  title: string;
  productFamily: ProductFamily;
  products: string[];
  stage: Stage;
  dates: ItemDates;
  clouds?: string[];
  tags: string[];
  accessMethod: AccessMethod;
  publishedAt: string;
  lastModified: string;
  /** Areas of large products ("Microsoft Teams::calling"), from areas.ts. Left out when none. */
  areas?: string[];
}

export interface ProductNode {
  family: ProductFamily;
  count: number;
  products: { name: string; count: number }[];
}

/** Ingestion bookkeeping per source. */
export interface SourceState {
  id: SourceId;
  lastAttempt?: string;
  lastSuccess?: string;
  lastFull?: string;
  lastError?: string;
  /** Opaque per-source marker, e.g. a Learn page's updated_at. */
  marker?: Record<string, string>;
  itemCount?: number;
}

/** How two items are related (see GET /api/items/{id}/related). */
export type RelationKind = 'same-feature' | 'similar' | 'shared-product';

export interface RelatedItem {
  id: string;
  title: string;
  source: SourceId;
  productFamily: ProductFamily;
  products: string[];
  stage: Stage;
  kind: RelationKind;
  /** Cosine similarity of the two items' texts, 0–1 (1 for shared-product links). */
  score: number;
  /** For shared-product links: the products both items list. */
  sharedProducts?: string[];
}

/**
 * GET /api/graph: the "meaning map" for the 3D view, index-based to stay small.
 * Items close together in `positions` have similar texts.
 */
export interface RelationsGraph {
  model: string;
  generatedAt: string;
  ids: string[];
  /** x, y, z per item (same order as `ids`), scaled to roughly −100…100. */
  positions: number[];
  /** Per item: its nearest neighbours as [index, score × 1000] pairs, flattened, best first. */
  neighbors: number[][];
}

/** What a "learn more" link is. */
export type ResourceKind = 'docs' | 'training' | 'sample' | 'article' | 'code' | 'qa';
/** Published by Microsoft, or by the community. */
export type ResourceOrigin = 'microsoft' | 'community';
/** Where links are searched. */
export type ResourceProviderId = 'learn' | 'learn-samples' | 'devblogs' | 'github' | 'stackoverflow';

/** Existing online content about a feature: a link with a short plain-text excerpt. */
export interface ResourceLink {
  url: string;
  title: string;
  /** Plain text, a few sentences at most. */
  excerpt?: string;
  kind: ResourceKind;
  origin: ResourceOrigin;
  /** Where it is published, e.g. "Microsoft Learn" or "GitHub · contoso/sample". */
  site: string;
  provider: ResourceProviderId;
  /** Published or last updated (ISO), when the site says. */
  date?: string;
  /** How closely it matches the feature's description, 0–1. */
  score: number;
}

/** The links found for one item. */
export interface ItemResources {
  id: string;
  checkedAt: string;
  /** The item's lastModified when it was checked (a change triggers a new search). */
  version: string;
  /** Providers that answered; one that was rate-limited is tried again on a later run. */
  providers: ResourceProviderId[];
  links: ResourceLink[];
}

/** GET /api/items/{id}/resources */
export interface ResourcesResponse {
  /** Links are collected only for active, recent items; false for the rest. */
  tracked: boolean;
  checkedAt?: string;
  links: ResourceLink[];
  /** When the item has little of its own: what was found for its most similar items. */
  similar: { id: string; title: string; score: number; links: ResourceLink[] }[];
}

/**
 * GET /api/resources: per item, each shown link as [kind, site domain, 1 when by Microsoft]. Enough to
 * count related content per type for the filters without loading every link.
 */
export interface ResourceIndex {
  updatedAt?: string;
  items: Record<string, [ResourceKind, string, 0 | 1][]>;
}

/**
 * A topic: features that read alike, grouped from the similarity network (see api/src/relations/topics.ts).
 * Computed after each ingestion; ids stay the same while most of a topic's members do.
 */
export interface Topic {
  id: string;
  /** A short name made from what the members share, e.g. "Azure Backup · vaults, immutable". */
  label: string;
  /** The words and word pairs that set the topic apart, most telling first. */
  terms: string[];
  /** Products at least a third of the members list, most common first. */
  products: string[];
  /** Member item ids, the most typical first. */
  members: string[];
  /** How alike the members are: mean similarity to the topic's centre, 0–1. */
  cohesion: number;
}

export interface TopicsFile {
  model: string;
  /** The algorithm version: topics are rebuilt when it changes. */
  version: number;
  generatedAt: string;
  topics: Topic[];
}

/** GET /api/topics: topics with their members still listed; `available` is false before the first run. */
export interface TopicsResponse {
  available: boolean;
  generatedAt?: string;
  topics: Topic[];
}
