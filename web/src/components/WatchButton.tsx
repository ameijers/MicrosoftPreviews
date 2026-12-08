// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { MAX_WATCHED, useWatch, watchActions } from '../watch';
import { BellIcon, BellOffIcon } from './icons';

/** "Watch" / "Watching" on a feature in the other views (DESIGN.md §3: "use Watch on any product"). */
export function WatchButton({ id, title }: { id: string; title: string }) {
  const { ids } = useWatch();
  const on = ids.includes(id);
  const full = !on && ids.length >= MAX_WATCHED;
  return (
    <button
      type="button"
      className={`btn${on ? ' btn-on' : ''}`}
      aria-pressed={on}
      aria-label={`Watch ${title}`}
      disabled={full}
      data-tip={
        full
          ? `You watch ${MAX_WATCHED} features, the most there is room for. Stop watching one to add this.`
          : on
            ? 'Stop following this feature.'
            : 'Follow this feature: the Watchlist shows when its dates or status change.'
      }
      onClick={() => watchActions.toggle(id)}
    >
      {on ? <BellOffIcon /> : <BellIcon />}
      {on ? 'Watching' : 'Watch'}
    </button>
  );
}
