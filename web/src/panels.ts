// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { useSyncExternalStore, type CSSProperties } from 'react';
import { readStored, writeStored } from './persist';

/**
 * Widths of the filter rail (left) and the detail panel (right), dragged by the reader and kept in
 * this browser. Applied as the design's --rail-width and --detail-width on the app shell.
 */
export type Panel = 'rail' | 'detail';

export const PANEL_LIMITS: Record<Panel, { min: number; max: number; initial: number }> = {
  rail: { min: 220, max: 480, initial: 272 },
  detail: { min: 300, max: 720, initial: 340 },
};

type Widths = Record<Panel, number>;
const KEY = 'radar.panels';

export const clampWidth = (panel: Panel, w: number) =>
  Math.round(Math.min(PANEL_LIMITS[panel].max, Math.max(PANEL_LIMITS[panel].min, w)));

const isWidths = (v: unknown): v is Widths =>
  !!v &&
  typeof v === 'object' &&
  typeof (v as Widths).rail === 'number' &&
  typeof (v as Widths).detail === 'number';

function initial(): Widths {
  const s = readStored(KEY, isWidths);
  return {
    rail: clampWidth('rail', s?.rail ?? PANEL_LIMITS.rail.initial),
    detail: clampWidth('detail', s?.detail ?? PANEL_LIMITS.detail.initial),
  };
}

let current = initial();
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function setPanelWidth(panel: Panel, width: number) {
  const w = clampWidth(panel, width);
  if (w === current[panel]) return;
  current = { ...current, [panel]: w };
  writeStored(KEY, current);
  listeners.forEach((l) => l());
}

export const usePanelWidths = () => useSyncExternalStore(subscribe, () => current);

/** The CSS variables for the shell. */
export const panelStyle = (w: Widths) =>
  ({ '--rail-width': `${w.rail}px`, '--detail-width': `${w.detail}px` }) as CSSProperties;
