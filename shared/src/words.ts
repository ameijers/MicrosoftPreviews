// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
/**
 * Words for explaining similarity and naming topics: lower case, without the words every roadmap item
 * uses ("preview", "support", "new"…) and without plain numbers.
 */
export const STOP_WORDS = new Set(
  (
    'a an and are as at be by for from in into is it its of on or the to with without new now ' +
    'support supports supported available availability general generally preview previews public private ' +
    'release released releases update updates updated feature features ga using use via your you can will ' +
    'more microsoft based enhanced enhancement enhancements improved improvements improvement capability ' +
    'capabilities option options ability allow allows end ends ending starting begins coming soon ' +
    'introducing introduces announcing added adds add change changes changed user users across also ' +
    'experience experiences when what how all any get gets out off per our their this that these those ' +
    'only other one two first within upcoming'
  ).split(' '),
);

/** Words of a text in order, lower case, stop words and plain numbers left out. */
export function wordList(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9+#.]+/)
    .map((w) => w.replace(/^\.+|\.+$/g, ''))
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w) && !/^[\d.]+$/.test(w));
}

export const wordSet = (text: string): Set<string> => new Set(wordList(text));

/** Single words and pairs of neighbouring words ("conditional access"), for naming a group of texts. */
export function termsOf(text: string): Set<string> {
  const out = new Set<string>();
  // Pairs only of words that were next to each other, in the same phrase (not across ":" or "–").
  for (const phrase of text.toLowerCase().split(/[:;,!?()[\]|–—/]+|\s-\s|\.\s/)) addTerms(phrase, out);
  return out;
}

function addTerms(phrase: string, out: Set<string>): void {
  const raw = phrase.split(/[^a-z0-9+#.]+/);
  let prev: string | undefined;
  for (const r of raw) {
    const w = r.replace(/^\.+|\.+$/g, '');
    const ok = w.length > 2 && !STOP_WORDS.has(w) && !/^[\d.]+$/.test(w);
    if (!ok) {
      prev = undefined;
      continue;
    }
    out.add(w);
    if (prev) out.add(`${prev} ${w}`);
    prev = w;
  }
}
