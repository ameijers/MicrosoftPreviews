// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
/**
 * Areas: a finer split of a few large products (Teams into Calling, Meetings, Chat…), for the filters.
 * The sources don't tag these: the Microsoft 365 roadmap says only "Microsoft Teams". So they are
 * keyword rules on the title and summary, written down here and tested. A feature can be in several
 * areas; one that matches none of its product's rules is in "Other".
 */

export interface AreaRule {
  id: string;
  label: string;
  /** Matched against the lower-cased title and summary. */
  match: RegExp;
}

export const OTHER_AREA = 'other';

export const AREAS: Record<string, AreaRule[]> = {
  'Microsoft Teams': [
    {
      id: 'calling',
      label: 'Calling & phone',
      match:
        /\b(calls?|calling|phones?|pstn|voicemail|dial\w*|callers?|call queues?|auto attendants?|queues?|direct routing|operator connect|e911|sip|voice|contact cent(er|re)s?)\b/,
    },
    {
      id: 'meetings',
      label: 'Meetings & events',
      match:
        /\b(meetings?|webinars?|town halls?|live events?|recordings?|transcripts?|transcription|captions?|breakout rooms?|lobby|presenters?|organizers?|interpret\w*|recap)\b/,
    },
    {
      id: 'chat',
      label: 'Chat & channels',
      // "Copilot Chat" is Copilot, not Teams chat.
      match:
        /(?<!copilot )\b(chats?|channels?|messages?|messaging|threads?|emojis?|reactions?|mentions?|communities)\b/,
    },
    {
      id: 'rooms',
      label: 'Rooms & devices',
      match: /\b(teams rooms?|rooms?|devices?|displays?|panels?|headsets?|peripherals?|signage|byod)\b/,
    },
    {
      id: 'copilot',
      label: 'Copilot & agents',
      match: /\b(copilot|agents?|facilitator)\b/,
    },
    {
      id: 'apps',
      label: 'Apps & workflows',
      match: /\b(apps?|workflows?|bots?|power automate|approvals|tabs?|planner|shifts|walkie.?talkie)\b/,
    },
    {
      id: 'admin',
      label: 'Admin & governance',
      match:
        /\b(admins?|administrators?|admin cent(er|re)|polic(y|ies)|compliance|retention|governance|powershell|tenants?|licens\w*)\b/,
    },
  ],
  'Microsoft Copilot (Microsoft 365)': [
    { id: 'chat', label: 'Copilot Chat', match: /\b(copilot chat|chat)\b/ },
    {
      id: 'agents',
      label: 'Agents',
      match: /\b(agents?|agent builder|copilot studio|declarative)\b/,
    },
    {
      id: 'apps',
      label: 'In Word, Excel, PowerPoint, Outlook, Teams',
      match: /\b(word|excel|powerpoint|outlook|onenote|loop|teams)\b/,
    },
    {
      id: 'knowledge',
      label: 'Search & knowledge',
      match: /\b(search|knowledge|connectors?|work iq|notebooks?|memory)\b/,
    },
    {
      id: 'admin',
      label: 'Admin & control',
      match:
        /\b(admins?|administrators?|admin cent(er|re)|polic(y|ies)|governance|licens\w*|reports?|analytics|dashboard|controls?)\b/,
    },
  ],
  Outlook: [
    {
      id: 'calendar',
      label: 'Calendar & scheduling',
      match: /\b(calendars?|meetings?|schedul\w*|bookings?|events?|rsvp|availability)\b/,
    },
    { id: 'mail', label: 'Mail', match: /\b(mail|emails?|e-mails?|inbox|messages?|folders?|attachments?)\b/ },
    { id: 'copilot', label: 'Copilot in Outlook', match: /\bcopilot\b/ },
  ],
  'Microsoft Purview': [
    { id: 'dlp', label: 'Data loss prevention', match: /\b(data loss prevention|dlp)\b/ },
    {
      id: 'protection',
      label: 'Labels & information protection',
      match: /\b(sensitivity labels?|information protection|encrypt\w*|labels?|labell?ing)\b/,
    },
    {
      id: 'ediscovery',
      label: 'eDiscovery & audit',
      match: /\b(ediscovery|audit\w*|legal holds?|content search)\b/,
    },
    {
      id: 'risk',
      label: 'Insider risk & communication compliance',
      match: /\b(insider risk|communication compliance|adaptive protection)\b/,
    },
    {
      id: 'lifecycle',
      label: 'Retention & records',
      match: /\b(retention|records management|data lifecycle)\b/,
    },
    {
      id: 'ai',
      label: 'AI and Copilot security',
      match: /\b(dspm|data security posture|ai|copilot|agents?)\b/,
    },
    {
      id: 'governance',
      label: 'Data governance & catalog',
      match:
        /\b(data map|data catalog|unified catalog|data governance|data quality|lineage|scans?|glossary)\b/,
    },
  ],
  'Microsoft Entra': [
    {
      id: 'governance',
      label: 'ID Governance',
      match: /\b(access reviews?|entitlement|lifecycle workflows?|id governance|privileged identity|pim)\b/,
    },
    {
      id: 'auth',
      label: 'Sign-in & Conditional Access',
      match:
        /\b(conditional access|mfa|multifactor|multi-factor|passkeys?|authenticat\w*|passwordless|fido2?|sign-ins?)\b/,
    },
    {
      id: 'external',
      label: 'External ID & guests',
      match: /\b(external id|b2b|b2c|guests?|external identit\w*)\b/,
    },
    { id: 'agents', label: 'Agent ID', match: /\b(agent id|agents?)\b/ },
    {
      id: 'network',
      label: 'Private & Internet Access',
      match: /\b(global secure access|private access|internet access|security service edge)\b/,
    },
    {
      id: 'apps',
      label: 'Apps & workload identities',
      match:
        /\b(workload identit\w*|managed identit\w*|app registrations?|service principals?|applications?)\b/,
    },
  ],
  'Microsoft Intune': [
    { id: 'windows', label: 'Windows', match: /\b(windows|autopilot)\b/ },
    { id: 'apple', label: 'Apple', match: /\b(ios|ipados|macos|apple)\b/ },
    { id: 'android', label: 'Android', match: /\bandroid\b/ },
    { id: 'apps', label: 'App management', match: /\b(apps?|win32|app protection)\b/ },
    {
      id: 'security',
      label: 'Security & compliance',
      match: /\b(compliance|endpoint privilege|epm|security baselines?|defender|remediations?)\b/,
    },
    { id: 'updates', label: 'Updates', match: /\b(updates?|patch\w*|hotpatch)\b/ },
  ],
};

/** "Microsoft Teams::calling", for each product of the item that has areas. */
export function areasOf(item: { products: string[]; title: string; summary?: string }): string[] {
  const out: string[] = [];
  const text = `${item.title} ${item.summary ?? ''}`.toLowerCase();
  for (const product of item.products) {
    const rules = AREAS[product];
    if (!rules) continue;
    const hits = rules.filter((r) => r.match.test(text)).map((r) => `${product}::${r.id}`);
    out.push(...(hits.length ? hits : [`${product}::${OTHER_AREA}`]));
  }
  return out;
}

/** The label of an area id within a product, "Other Teams" for the rest. */
export function areaLabel(product: string, id: string): string {
  if (id === OTHER_AREA) return `Other ${product.replace(/^Microsoft /, '').replace(/ \(.*\)$/, '')}`;
  return AREAS[product]?.find((a) => a.id === id)?.label ?? id;
}
