// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, ExportIcon } from './icons';

export type ExportFormat = 'csv' | 'md' | 'pdf';

const FORMATS: { id: ExportFormat; label: string; hint: string }[] = [
  { id: 'csv', label: 'CSV for Excel', hint: 'One row per feature, every date in its own column.' },
  { id: 'md', label: 'Markdown', hint: 'A readable list per product family, for wikis, Teams or email.' },
  { id: 'pdf', label: 'PDF or print', hint: 'A clean report to print or save as PDF.' },
];

/** The Export button: a small menu with the three formats (a menu button, per the ARIA pattern). */
export function ExportMenu({ count, onExport }: { count: number; onExport: (f: ExportFormat) => void }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const items = () => [...(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])];

  useEffect(() => {
    if (!open) return;
    items()[0]?.focus();
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !button.current?.contains(t)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const close = (focus = true) => {
    setOpen(false);
    if (focus) button.current?.focus();
  };
  const onKey = (e: React.KeyboardEvent) => {
    const list = items();
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    const go = (i: number) => list[(i + list.length) % list.length]?.focus();
    if (e.key === 'Escape') close();
    else if (e.key === 'Tab') close(false);
    else if (e.key === 'ArrowDown') go(at + 1);
    else if (e.key === 'ArrowUp') go(at - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(list.length - 1);
    else return;
    if (e.key !== 'Tab') e.preventDefault();
  };

  return (
    <div className="menu-wrap">
      <button
        ref={button}
        className="btn"
        type="button"
        disabled={count === 0}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`Export ${count} features`}
        data-tip={
          open ? undefined : 'Download the features shown now: CSV for Excel, Markdown, or a PDF report.'
        }
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <ExportIcon />
        Export
        <ChevronDown />
      </button>
      {open && (
        <div ref={menu} id={id} className="menu" role="menu" aria-label="Export as" onKeyDown={onKey}>
          {FORMATS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => {
                close();
                onExport(f.id);
              }}
            >
              <span className="menu-label">{f.label}</span>
              <span className="menu-hint">{f.hint}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
