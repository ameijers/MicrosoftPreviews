// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { Link } from './common';

/** The address's filters without the selected feature (that would open its details). */
export function withoutItem(search: string): string {
  const p = new URLSearchParams(search);
  p.delete('item');
  const out = p.toString().replace(/%3A/g, ':');
  return out ? `?${out}` : '';
}

/**
 * Simple or Full: two links that keep the filters. Simple is one page with three plain lists; Full is
 * everything else. The site reopens the one used last.
 */
export function ModeSwitch({ simple, search }: { simple: boolean; search: string }) {
  const filters = withoutItem(search);
  return (
    <nav className="segmented mode-switch" aria-label="Interface">
      <Link
        className="seg"
        href={`/simple${filters}`}
        aria-current={simple ? 'page' : undefined}
        data-tip="A calm page with three lists: what's new, what's coming and what's going away."
      >
        Simple
      </Link>
      <Link
        className="seg"
        href={`/${filters}`}
        aria-current={simple ? undefined : 'page'}
        data-tip="Everything: the quarter board, timelines, topics, relations and all the filters."
      >
        Full
      </Link>
    </nav>
  );
}
