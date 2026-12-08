// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { readStored, restoreView, saveView, storedView, writeStored } from '../src/persist';

const isNumber = (v: unknown): v is number => typeof v === 'number';

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

describe('stored settings', () => {
  it('round-trips values and ignores invalid ones', () => {
    writeStored('n', 3);
    expect(readStored('n', isNumber)).toBe(3);
    writeStored('n', 'three');
    expect(readStored('n', isNumber)).toBeUndefined();
    window.localStorage.setItem('n', '{broken');
    expect(readStored('n', isNumber)).toBeUndefined();
  });
});

describe('restoreView', () => {
  it('puts the last view back when the home page opens without a query', () => {
    saveView('?fam=Azure&st=-ga');
    restoreView();
    expect(window.location.pathname + window.location.search).toBe('/?fam=Azure&st=-ga');
  });

  it('goes back to the last view’s path too', () => {
    saveView('/timeline?fam=Azure');
    restoreView();
    expect(window.location.pathname + window.location.search).toBe('/timeline?fam=Azure');
  });

  it('lets a shared link win, and leaves other pages alone', () => {
    saveView('/relations?fam=Azure');
    window.history.replaceState(null, '', '/?st=ga');
    restoreView();
    expect(window.location.search).toBe('?st=ga');
    for (const path of ['/sources', '/compare']) {
      window.history.replaceState(null, '', path);
      restoreView();
      expect(window.location.pathname + window.location.search).toBe(path);
    }
  });

  it('always opens the full view, keeping the filters of a stored simple page', () => {
    window.history.replaceState(null, '', '/');
    saveView('/simple?fam=Azure');
    restoreView();
    expect(window.location.pathname + window.location.search).toBe('/?fam=Azure');
  });

  it('stores an all-defaults view as empty', () => {
    saveView('');
    expect(storedView()).toBe('');
    restoreView();
    expect(window.location.search).toBe('');
  });
});
