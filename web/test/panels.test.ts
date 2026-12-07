// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest';
import { clampWidth, panelStyle, PANEL_LIMITS } from '../src/panels';

describe('resizable panels', () => {
  it('keeps widths within limits and sets the design variables', () => {
    expect(clampWidth('rail', 100)).toBe(PANEL_LIMITS.rail.min);
    expect(clampWidth('detail', 5000)).toBe(PANEL_LIMITS.detail.max);
    expect(clampWidth('rail', 300.4)).toBe(300);
    expect(panelStyle({ rail: 300, detail: 420 })).toEqual({
      '--rail-width': '300px',
      '--detail-width': '420px',
    });
  });
});
