// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { decode } from 'html-entities';
import sanitize from 'sanitize-html';
import type { Link } from '@radar/shared';

/** Unwraps Outlook Safe Links (`*.safelinks.protection.outlook.com/?url=…`) to the original URL. */
export function unwrapSafeLinks(url: string): string {
  try {
    const u = new URL(url);
    if (/\.safelinks\.protection\.outlook\.com$/i.test(u.hostname)) {
      const inner = u.searchParams.get('url');
      if (inner) return unwrapSafeLinks(inner);
    }
  } catch {
    // not an absolute URL; leave as is
  }
  return url;
}

/**
 * Normalises a link given by a source: trims it, adds a missing scheme ("aka.ms/x"), unwraps Safe Links,
 * and rejects placeholders such as "TBD". Only http(s) URLs are returned.
 */
export function normalizeUrl(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  let s = decode(raw.trim());
  if (!s || /^(tbd|n\/?a|none|-)$/i.test(s)) return undefined;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) {
    if (!/^[\w-]+(\.[\w-]+)+(\/|$)/.test(s)) return undefined; // not domain-like
    s = `https://${s}`;
  }
  try {
    const u = new URL(unwrapSafeLinks(s));
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Splits a field that may hold several links ("https://a; https://b", "aka.ms/x, https://y")
 * into normalised URLs, dropping placeholders and duplicates.
 */
export function splitUrls(raw: string | null | undefined): string[] {
  if (!raw) return [];
  // URLs never contain whitespace; ';' / '|' / ', ' separate several links.
  const parts = raw.split(/[\s|]+|;\s*|,\s+/);
  return [...new Set(parts.map((p) => normalizeUrl(p)).filter((u): u is string => !!u))];
}

const SANITIZE_OPTIONS: sanitize.IOptions = {
  allowedTags: [
    'p',
    'br',
    'hr',
    'div',
    'span',
    'b',
    'strong',
    'i',
    'em',
    'u',
    's',
    'sub',
    'sup',
    'code',
    'pre',
    'blockquote',
    'ul',
    'ol',
    'li',
    'a',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'table',
    'thead',
    'tbody',
    'tr',
    'th',
    'td',
  ],
  // rel/target are set by the <a> transform below.
  allowedAttributes: {
    a: ['href', 'title', 'rel', 'target'],
    th: ['colspan', 'rowspan'],
    td: ['colspan', 'rowspan'],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  // Drop the content of these entirely, not just the tags.
  nonTextTags: ['script', 'style', 'textarea', 'noscript', 'iframe', 'object'],
  transformTags: {
    a: (tagName, attribs) => {
      const href = attribs.href ? normalizeUrl(attribs.href) : undefined;
      // Source "title" attributes often repeat the wrapped Safe Link; drop them when unwrapping.
      const title = attribs.title && !/safelinks/i.test(attribs.title) ? attribs.title : undefined;
      return {
        tagName,
        attribs: {
          ...(href ? { href } : {}),
          ...(title ? { title } : {}),
          rel: 'noopener noreferrer',
          target: '_blank',
        },
      };
    },
    h1: 'h2',
  },
  allowedSchemesAppliedToAttributes: ['href'],
  exclusiveFilter: (frame) => frame.tag === 'a' && !frame.attribs.href && !frame.text.trim(),
};

/** Sanitises HTML from a source for safe rendering (the client sanitises again with DOMPurify). */
export function sanitizeHtml(html: string): string {
  return sanitize(html, SANITIZE_OPTIONS).trim();
}

export const looksLikeHtml = (s: string) => /<\/?[a-z][\w-]*(\s[^>]*)?>/i.test(s);

/** Escapes plain text and turns line breaks into paragraphs / <br>. */
export function plainTextToHtml(text: string): string {
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return text
    .trim()
    .split(/\r?\n\s*\r?\n/)
    .filter((p) => p.trim())
    .map((p) => `<p>${esc(p.trim()).replace(/\r?\n/g, '<br>')}</p>`)
    .join('');
}

/** Accepts plain text or HTML from a source and returns sanitised HTML. */
export function toSafeHtml(input: string | null | undefined): string {
  if (!input) return '';
  return looksLikeHtml(input) ? sanitizeHtml(input) : plainTextToHtml(decode(input));
}

/** Converts HTML (or plain text) to a single line of plain text. */
export function htmlToText(html: string): string {
  const withBreaks = html.replace(/<(br|\/p|\/li|\/h\d|\/div|\/tr)\s*\/?>/gi, ' ');
  const stripped = sanitize(withBreaks, {
    allowedTags: [],
    allowedAttributes: {},
    nonTextTags: ['script', 'style'],
  });
  return decode(stripped)
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Shortens text to at most `max` characters, at a word boundary, with an ellipsis. */
export function summarize(text: string, max = 300): string {
  const t = text.trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,.;:–-]+$/, '')}…`;
}

/** Extracts unique http(s) links (unwrapped) with their link text from (sanitised or raw) HTML. */
export function extractLinks(html: string): Link[] {
  const out: Link[] = [];
  const seen = new Set<string>();
  for (const m of html.matchAll(/<a\b[^>]*\bhref\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi)) {
    const url = normalizeUrl(m[2]!);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push({ label: htmlToText(m[3]!) || url, url });
  }
  // Bare URLs in text
  for (const m of htmlToText(html).matchAll(/\bhttps?:\/\/[^\s<>"')\]]+/gi)) {
    const url = normalizeUrl(m[0].replace(/[.,;:]+$/, ''));
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push({ label: url, url });
  }
  return out;
}
