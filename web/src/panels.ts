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

/**
 * Whether each side panel is shown. On wide screens the panels sit beside the view and the reader's
 * choice is kept in this browser. Below NARROW they fold to a strip at the screen edge and open as a
 * drawer over the view, closed by default (nothing is pushed below the content).
 */
export const NARROW = '(max-width: 1099px)';
const OPEN_KEY = 'radar.panels.open';
type Open = Record<Panel, boolean>;
const isOpen = (v: unknown): v is Open =>
  !!v &&
  typeof v === 'object' &&
  typeof (v as Open).rail === 'boolean' &&
  typeof (v as Open).detail === 'boolean';

export interface PanelsShown {
  /** Narrow screen: panels are drawers. */
  narrow: boolean;
  open: Open;
}

const media =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(NARROW)
    : undefined;
let wide: Open = readStored(OPEN_KEY, isOpen) ?? { rail: true, detail: true };
let drawers: Open = { rail: false, detail: false };
const shownNow = (): PanelsShown => {
  const narrow = media?.matches ?? false;
  return { narrow, open: narrow ? drawers : wide };
};
let shown = shownNow();
const showListeners = new Set<() => void>();
const emitShown = () => {
  shown = shownNow();
  showListeners.forEach((l) => l());
};
media?.addEventListener('change', () => {
  drawers = { rail: false, detail: false };
  emitShown();
});

/** Show or hide a side panel (a drawer on narrow screens; only one drawer is open at a time). */
export function setPanelOpen(panel: Panel, open: boolean) {
  if (shown.narrow) {
    drawers = { rail: false, detail: false, [panel]: open };
  } else {
    wide = { ...wide, [panel]: open };
    writeStored(OPEN_KEY, wide);
  }
  emitShown();
}

export const usePanelsShown = () =>
  useSyncExternalStore(
    (l) => {
      showListeners.add(l);
      return () => showListeners.delete(l);
    },
    () => shown,
    () => shown,
  );

/** The current state, outside React. */
export const panelsShown = () => shown;
