// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { useEffect, useRef, type ReactNode } from 'react';
import { setPanelOpen, usePanelsShown, type Panel } from '../panels';
import { ChevronLeft, ChevronRight } from './icons';
import { PanelResizer } from './PanelResizer';

interface Props {
  panel: Panel;
  /** "Filters", "Details": the strip's label and the panel's name. */
  label: string;
  /** Shown after the label on the strip, e.g. how many filters are applied. */
  badge?: string;
  /** A dot on the strip: something is selected. */
  marker?: boolean;
  /** Extra classes on the panel (e.g. "rel-panel"). */
  className?: string;
  /** The panel's accessible name: a label, or the id of its heading. */
  name: { label: string } | { labelledBy: string };
  children: ReactNode;
}

/**
 * A side panel that folds away: the filters to the left edge, the details to the right edge. On wide
 * screens it sits beside the view (resizable, and folded or not as the reader left it). On narrow
 * screens it is a strip that opens as a drawer over the view, so it never drops below the content.
 */
export function SidePanel({ panel, label, badge, marker, className = '', name, children }: Props) {
  const { narrow, open } = usePanelsShown();
  const shown = open[panel];
  const base = `${panel === 'rail' ? 'rail' : 'detail'} ${className}`.trim();
  const id = `${panel}-panel`;
  const aria = 'label' in name ? { 'aria-label': name.label } : { 'aria-labelledby': name.labelledBy };
  const hideRef = useRef<HTMLButtonElement>(null);
  const stripRef = useRef<HTMLButtonElement>(null);
  const drawer = narrow && shown;

  // Folding gives the focus to the strip that opens it again.
  const close = () => {
    setPanelOpen(panel, false);
    requestAnimationFrame(() => stripRef.current?.focus());
  };

  // A drawer takes the focus when it opens and closes with Escape.
  useEffect(() => {
    if (!drawer) return;
    hideRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setPanelOpen(panel, false);
      requestAnimationFrame(() => stripRef.current?.focus());
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawer, panel]);
  const word = label.toLowerCase();

  const strip = (
    <button
      ref={stripRef}
      type="button"
      className="panel-strip"
      aria-expanded={shown}
      aria-controls={id}
      title={`${shown ? 'Hide' : 'Show'} ${word}`}
      onClick={() => setPanelOpen(panel, !shown)}
    >
      {panel === 'rail' ? <ChevronRight /> : <ChevronLeft />}
      <span className="panel-strip-label">
        {label}
        {badge ? ` ${badge}` : ''}
      </span>
      {marker && <span className="panel-strip-dot" aria-hidden="true" />}
    </button>
  );
  const head = (
    <div className={`panel-head panel-head-${panel}`}>
      <span className="eyebrow">{label}</span>
      <button
        ref={hideRef}
        type="button"
        className="panel-hide"
        aria-expanded={true}
        aria-controls={id}
        aria-label={`Hide ${word}`}
        title={`Hide ${word}`}
        onClick={close}
      >
        {panel === 'rail' ? <ChevronLeft /> : <ChevronRight />}
      </button>
    </div>
  );

  if (!shown)
    return (
      // Folded, its heading isn't there to name it.
      <aside className={`${base} collapsed`} aria-label={'label' in name ? name.label : label} id={id}>
        {strip}
      </aside>
    );
  if (drawer)
    return (
      <>
        <div className={`${base} collapsed`}>{strip}</div>
        <div className="panel-backdrop" aria-hidden="true" onClick={close} />
        <aside className={`${base} drawer drawer-${panel}`} {...aria} id={id}>
          {head}
          {children}
        </aside>
      </>
    );
  return (
    <aside className={base} {...aria} id={id}>
      <PanelResizer panel={panel} />
      {head}
      {children}
    </aside>
  );
}
