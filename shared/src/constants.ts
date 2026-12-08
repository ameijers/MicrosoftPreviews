// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import type { AccessInfo, AccessMethod, CollectionMethod, ProductFamily, SourceId, Stage } from './types.js';

export interface StageInfo {
  label: string;
  /** Short description shown in legends and tooltips. */
  description: string;
}

export const STAGES: Record<Stage, StageInfo> = {
  planned: { label: 'Planned', description: 'Announced or in development; not yet available to customers.' },
  'private-preview': { label: 'Private preview', description: 'Available to select customers only.' },
  'public-preview': { label: 'Public preview', description: 'Anyone can try it; not for production use.' },
  'rolling-out': { label: 'Rolling out', description: 'Being deployed to tenants now.' },
  ga: { label: 'Generally available', description: 'Released for production use.' },
  retiring: { label: 'Retiring', description: 'Scheduled for retirement.' },
  cancelled: { label: 'Cancelled', description: 'No longer planned.' },
  unknown: { label: 'Unknown', description: 'The source does not state a stage.' },
};

/** Lifecycle order, used for sorting and legends. */
export const STAGE_ORDER: Stage[] = [
  'planned',
  'private-preview',
  'public-preview',
  'rolling-out',
  'ga',
  'retiring',
  'cancelled',
  'unknown',
];

export const PRODUCT_FAMILIES: ProductFamily[] = [
  'Microsoft 365',
  'Azure',
  'Security',
  'Dynamics 365',
  'Power Platform',
  'Fabric',
  'Windows',
  'Developer',
];

export const COLLECTION_METHODS: Record<CollectionMethod, string> = {
  'json-api': 'Public JSON API',
  rss: 'RSS feed',
  html: 'Web page, read as HTML',
  'graph-api': 'Microsoft Graph API (your tenant)',
};

export const SOURCES: Record<
  SourceId,
  { label: string; homepage: string; description: string; method: CollectionMethod }
> = {
  m365: {
    label: 'Microsoft Copilot Roadmap',
    homepage: 'https://www.microsoft.com/microsoft-365/roadmap',
    description:
      'The public Microsoft 365 roadmap (now the Copilot Roadmap): features in development, rolling out and launched across Microsoft 365, Teams, Copilot, Dynamics 365 and Power Platform.',
    method: 'json-api',
  },
  azure: {
    label: 'Azure Updates',
    homepage: 'https://azure.microsoft.com/updates',
    description:
      'Azure Updates: previews, general availability and retirements for every Azure service, with planned dates.',
    method: 'json-api',
  },
  fabric: {
    label: 'Fabric roadmap',
    homepage: 'https://roadmap.fabric.microsoft.com/',
    description:
      'The Microsoft Fabric release plan: planned and shipped preview and GA dates per Fabric workload.',
    method: 'json-api',
  },
  learn: {
    label: "Microsoft Learn — What's new",
    homepage: 'https://learn.microsoft.com/',
    description:
      'Pages on Microsoft Learn: "What\'s new" for security, management and data products, the Microsoft 365 Copilot release notes, the Windows deprecated features, the Windows message center and the Azure DevOps features timeline. They cover previews, releases and deprecations that the roadmaps don\'t list.',
    method: 'html',
  },
  'windows-insider': {
    label: 'Windows Insider blog',
    homepage: 'https://blogs.windows.com/windows-insider/',
    description:
      'Feature announcements from the Windows Insider Program. Posts that only announce a new build are skipped.',
    method: 'rss',
  },
  github: {
    label: 'GitHub changelog',
    homepage: 'https://github.blog/changelog/',
    description: 'The GitHub changelog: public and private previews and GA releases of GitHub features.',
    method: 'rss',
  },
  edge: {
    label: 'Microsoft Edge release notes',
    homepage: 'https://learn.microsoft.com/deployedge/',
    description:
      'Release notes for the Microsoft Edge Beta channel: features coming to the next Edge version.',
    method: 'html',
  },
  lifecycle: {
    label: 'Microsoft Lifecycle',
    homepage: 'https://learn.microsoft.com/lifecycle/',
    description:
      'The Microsoft Lifecycle "Ending support" pages for this year and next: products and versions that retire or reach the end of support, with the date.',
    method: 'html',
  },
  graph: {
    label: 'Microsoft Graph changelog',
    homepage: 'https://developer.microsoft.com/graph/changelog',
    description:
      'Changes to the Microsoft Graph API in the last 12 months: new resources and methods in beta (preview) and v1.0 (GA), and deprecations.',
    method: 'rss',
  },
  'message-center': {
    label: 'Message Center (your tenant)',
    homepage: 'https://admin.microsoft.com/',
    description:
      'Microsoft 365 Message Center posts for one tenant, read through Microsoft Graph. Off by default; turn it on with FEATURE_MESSAGE_CENTER.',
    method: 'graph-api',
  },
};

export const ACCESS_METHODS: Record<AccessMethod, string> = {
  'self-serve-portal': 'Self-serve in the portal',
  'cli-feature-flag': 'CLI / feature flag',
  'tenant-setting': 'Admin turns on a tenant setting',
  'targeted-release': 'Targeted release',
  'insider-channel': 'Insider / preview channel',
  'signup-form': 'Sign-up form',
  'contact-microsoft': 'Contact Microsoft',
  automatic: 'Automatic',
  unknown: 'Not stated',
};

export const ACCESS_CONFIDENCE: Record<AccessInfo['confidence'], string> = {
  'from-source': 'From the source',
  'rule-based': 'General guidance for this product (rule-based)',
  'ai-suggested': 'AI suggestion from the item text; verify before relying on it',
  unknown: 'The source does not say',
};
