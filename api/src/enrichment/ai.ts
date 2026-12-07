// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import type { TokenCredential } from '@azure/identity';
import type { AccessInfo, AccessMethod, PreviewItem } from '@radar/shared';
import type { Logger } from '../adapters/types.js';
import { htmlToText } from '../util/html.js';

/**
 * Optional Azure OpenAI pass (FEATURE_AI_ENRICHMENT=true): for preview items the rules could not place,
 * ask the model to extract how to get access, using only what the item's own text says.
 * Authenticates with managed identity (Cognitive Services OpenAI User role); no API key.
 * Only new or changed items reach this step, so the same item is not sent again every run.
 */
export interface AiOptions {
  endpoint: string;
  deployment: string;
  credential: TokenCredential;
  maxItemsPerRun: number;
  logger: Logger;
  fetchImpl?: typeof fetch;
}

const METHODS: AccessMethod[] = [
  'self-serve-portal',
  'cli-feature-flag',
  'tenant-setting',
  'targeted-release',
  'insider-channel',
  'signup-form',
  'contact-microsoft',
  'automatic',
  'unknown',
];

const SYSTEM_PROMPT = `You extract how a customer gets access to a Microsoft preview feature.
Use ONLY the text provided. If the text does not say how to get access, answer with method "unknown" and no steps.
Never invent URLs, menu paths, flag names or programs.
Answer as JSON: {"method": one of ${METHODS.join(', ')}, "steps": string[] (max 4, short), "requirements": string[] (licences, roles, regions; max 3)}`;

const API_VERSION = '2024-10-21';

export async function suggestAccess(item: PreviewItem, opts: AiOptions): Promise<AccessInfo | undefined> {
  const token = await opts.credential.getToken('https://cognitiveservices.azure.com/.default');
  if (!token) throw new Error('No token for Azure OpenAI');
  const url = `${opts.endpoint.replace(/\/$/, '')}/openai/deployments/${encodeURIComponent(opts.deployment)}/chat/completions?api-version=${API_VERSION}`;
  const text = `Title: ${item.title}\nProducts: ${item.products.join(', ')}\nStage: ${item.stage}\n\n${htmlToText(item.descriptionHtml).slice(0, 4000)}`;
  const res = await (opts.fetchImpl ?? fetch)(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: text },
      ],
      temperature: 0,
      max_tokens: 400,
      response_format: { type: 'json_object' },
    }),
  });
  if (!res.ok) throw new Error(`Azure OpenAI returned ${res.status}`);
  const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  return parseSuggestion(body.choices?.[0]?.message?.content);
}

/** Validates the model's JSON; anything unexpected is dropped rather than trusted. */
export function parseSuggestion(content: string | undefined): AccessInfo | undefined {
  if (!content) return undefined;
  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch {
    return undefined;
  }
  const d = data as { method?: unknown; steps?: unknown; requirements?: unknown };
  if (typeof d.method !== 'string' || !METHODS.includes(d.method as AccessMethod) || d.method === 'unknown') {
    return undefined;
  }
  const strings = (v: unknown, max: number) =>
    (Array.isArray(v) ? v : [])
      .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      .map((s) => s.trim().slice(0, 300))
      .slice(0, max);
  const requirements = strings(d.requirements, 3);
  return {
    method: d.method as AccessMethod,
    steps: strings(d.steps, 4),
    links: [],
    ...(requirements.length ? { requirements } : {}),
    confidence: 'ai-suggested',
  };
}

const AI_STAGES = new Set(['private-preview', 'public-preview']);

export function createAiEnricher(opts: AiOptions) {
  return async (items: PreviewItem[]): Promise<PreviewItem[]> => {
    let budget = opts.maxItemsPerRun;
    const out: PreviewItem[] = [];
    for (const item of items) {
      if (
        budget <= 0 ||
        item.removedAt ||
        !AI_STAGES.has(item.stage) ||
        item.howToAccess.method !== 'unknown'
      ) {
        out.push(item);
        continue;
      }
      budget--;
      try {
        const access = await suggestAccess(item, opts);
        out.push(access ? { ...item, howToAccess: access } : item);
      } catch (e) {
        opts.logger.warn('ai enrichment failed', { id: item.id, error: String(e) });
        out.push(item);
      }
    }
    return out;
  };
}
