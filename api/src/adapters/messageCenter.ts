// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import type { TokenCredential } from '@azure/identity';
import { parseFuzzyDate, type ItemDates, type MappedItem, type Stage } from '@radar/shared';
import { itemId } from '../util/id.js';
import { htmlToText, sanitizeHtml, summarize } from '../util/html.js';
import { pickFamily } from './productFamily.js';
import type { FetchContext, FetchResult, SourceAdapter } from './types.js';
import { unknownAccess } from './types.js';

/**
 * Optional extension point: Microsoft 365 Message Center posts for YOUR tenant via Microsoft Graph
 * (ServiceMessage.Read.All, application permission). Off unless FEATURE_MESSAGE_CENTER=true.
 * Note: enabling it shows your tenant's Message Center posts to everyone who can open the site, so put the
 * site behind authentication (Static Web Apps roles) if you turn it on.
 */
export const GRAPH_MESSAGES =
  'https://graph.microsoft.com/v1.0/admin/serviceAnnouncement/messages?$top=100&$orderby=lastModifiedDateTime desc';

export interface GraphMessage {
  id: string;
  title: string;
  category?: string;
  services?: string[];
  tags?: string[];
  startDateTime?: string;
  endDateTime?: string;
  actionRequiredByDateTime?: string | null;
  lastModifiedDateTime?: string;
  isMajorChange?: boolean;
  body?: { contentType?: string; content?: string };
}

export interface MessageCenterOptions {
  tenantId?: string;
  clientId?: string;
  /** Resolved by the platform from a Key Vault reference; never stored in the repo or app settings in plain text. */
  clientSecret?: string;
  /** Used when there is no client secret (managed identity granted the Graph app role). */
  credential?: TokenCredential;
  fetchImpl?: typeof fetch;
}

async function graphToken(opts: MessageCenterOptions): Promise<string> {
  if (opts.clientSecret && opts.tenantId && opts.clientId) {
    const res = await (opts.fetchImpl ?? fetch)(
      `https://login.microsoftonline.com/${encodeURIComponent(opts.tenantId)}/oauth2/v2.0/token`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: opts.clientId,
          client_secret: opts.clientSecret,
          scope: 'https://graph.microsoft.com/.default',
          grant_type: 'client_credentials',
        }),
      },
    );
    if (!res.ok) throw new Error(`Graph token request failed: ${res.status}`);
    return ((await res.json()) as { access_token: string }).access_token;
  }
  if (!opts.credential) throw new Error('Message Center needs GRAPH_* settings or a managed identity');
  const token = await opts.credential.getToken('https://graph.microsoft.com/.default');
  if (!token) throw new Error('No Graph token');
  return token.token;
}

export function messageStage(m: GraphMessage): Stage {
  const tags = (m.tags ?? []).map((t) => t.toLowerCase());
  if (tags.includes('retirement') || /\b(retir|deprecat)/i.test(m.title)) return 'retiring';
  if (/\bpreview\b/i.test(m.title)) return 'public-preview';
  return 'rolling-out';
}

export function mapMessage(m: GraphMessage): MappedItem {
  const stage = messageStage(m);
  const start = parseFuzzyDate(m.startDateTime);
  const action = parseFuzzyDate(m.actionRequiredByDateTime);
  const dates: ItemDates = {
    ...(start ? { announced: start } : {}),
    ...(stage === 'rolling-out' && start ? { rolloutStart: start } : {}),
    ...(stage === 'public-preview' && start ? { previewStart: start } : {}),
    ...(stage === 'retiring' && action ? { retirementDate: action } : {}),
  };
  const descriptionHtml = sanitizeHtml(m.body?.content ?? '');
  const services = m.services ?? [];
  return {
    id: itemId('message-center', m.id),
    source: 'message-center',
    sourceId: m.id,
    sourceUrl: `https://admin.microsoft.com/?ref=MessageCenter/:/messages/${encodeURIComponent(m.id)}`,
    sourceStatus: m.category ?? null,
    kind: 'announcement',
    title: `${m.title} (${m.id})`,
    summary: summarize(htmlToText(descriptionHtml)),
    descriptionHtml,
    productFamily: pickFamily(services, 'Microsoft 365', m.title),
    products: services,
    stage,
    dates,
    howToAccess: unknownAccess(),
    tags: [...(m.tags ?? []), ...(m.isMajorChange ? ['Major change'] : [])],
    publishedAt: m.startDateTime ?? m.lastModifiedDateTime ?? new Date(0).toISOString(),
  };
}

export function createMessageCenterAdapter(opts: MessageCenterOptions): SourceAdapter<GraphMessage[]> {
  return {
    id: 'message-center',
    label: 'Message Center (your tenant)',
    incremental: false,
    async fetch(ctx: FetchContext): Promise<FetchResult<GraphMessage[]>> {
      const token = await graphToken(opts);
      const out: GraphMessage[] = [];
      let url: string | undefined = GRAPH_MESSAGES;
      let requests = 0;
      while (url && requests < (ctx.maxPages ?? 20)) {
        if (requests > 0) await ctx.http.pause(1000);
        const page: { value: GraphMessage[]; '@odata.nextLink'?: string } = await ctx.http.getJson(url, {
          headers: { Authorization: `Bearer ${token}` },
        });
        requests++;
        out.push(...page.value);
        url = page['@odata.nextLink'];
      }
      return { raw: out, fetchedAt: new Date().toISOString(), full: !url, requests };
    },
    map(raw, ctx) {
      const out: MappedItem[] = [];
      for (const m of raw) {
        try {
          out.push(mapMessage(m));
        } catch (e) {
          ctx.logger?.warn('message could not be mapped', { id: m.id, error: String(e) });
        }
      }
      return out;
    },
  };
}
