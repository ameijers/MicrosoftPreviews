// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';

/**
 * The welcome tour: six short steps that point at the parts of the page. It opens by itself on the
 * first visit (once per browser) and again from the "?" button in the top bar.
 */

export const TOUR_KEY = 'radar.tour.done';

interface Step {
  title: string;
  text: string;
  /** What it points at; the first one found on the page. None, or none visible: shown in the middle. */
  target?: string[];
}

const STEPS: Step[] = [
  {
    title: 'Welcome to Preview Radar',
    text: "It shows what Microsoft is previewing, releasing and retiring, read every 6 hours from public Microsoft sources. This tour takes six short steps. Want less on screen? Choose 'Simple' at the top for three plain lists: new, coming and going.",
  },
  {
    title: 'Six ways to look',
    text: 'Quarter shows one quarter month by month. Compare puts two quarters side by side. Timeline draws each feature from announcement to release. Topics groups features by subject, Relations shows what connects, and Watchlist follows the features you pick.',
    target: ['.viewnav'],
  },
  {
    title: 'Narrow it down',
    text: "Filter by status, product family, cloud or related content. Click once to include, again to exclude. 'Find a product or area' searches every family at once: try 'Teams calling' or 'contact center'.",
    target: ['aside.rail.panel-wide', 'aside.rail'],
  },
  {
    title: 'Read the cards',
    text: 'Each card is a milestone. Its shape and colour give the status: a dashed outline is announced but not reached yet, half-filled is a public preview, filled is released. Click a card for its details.',
    target: ['#main'],
  },
  {
    title: 'The details',
    text: 'The selected feature: its lifecycle with dates, how to get access, similar features and related docs. Watch it to see in the Watchlist when its dates or status change.',
    target: ['aside.detail.panel-wide', 'aside.detail'],
  },
  {
    title: 'Keep, share and export',
    text: 'Save view keeps your filters under a name. Export gives a CSV for Excel, Markdown, or a PDF report. The sun and moon button switches between light and dark. The address bar always holds the view, so you can share it as a link. Rest the mouse on anything for an explanation.',
    target: ['.appbar-actions'],
  },
];

// The tour's open state, shared by the "?" button and the tour itself.
let open = false;
const listeners = new Set<() => void>();
const setOpen = (v: boolean) => {
  open = v;
  listeners.forEach((l) => l());
};
export const startTour = () => setOpen(true);
const useOpen = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => open,
    () => false,
  );

const seen = () => {
  try {
    return localStorage.getItem(TOUR_KEY) === '1';
  } catch {
    return true;
  }
};
const markSeen = () => {
  try {
    localStorage.setItem(TOUR_KEY, '1');
  } catch {
    // Private mode: the tour may show again next time.
  }
};

function targetOf(step: Step): HTMLElement | undefined {
  for (const sel of step.target ?? []) {
    const el = document.querySelector<HTMLElement>(sel);
    const r = el?.getBoundingClientRect();
    if (el && r && r.width > 40 && r.height > 20) return el;
  }
  return undefined;
}

const W = 340;
const GAP = 14;

/** Next to the target where there's room: right, left, below, above; in the middle without one. */
function place(r: DOMRect | undefined, h: number) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const clampY = (y: number) => Math.min(Math.max(y, 12), vh - h - 12);
  const clampX = (x: number) => Math.min(Math.max(x, 12), vw - W - 12);
  if (!r) return { left: (vw - W) / 2, top: Math.max(12, (vh - h) / 2) };
  if (vw - r.right > W + GAP * 2) return { left: r.right + GAP, top: clampY(r.top + 16) };
  if (r.left > W + GAP * 2) return { left: r.left - W - GAP, top: clampY(r.top + 16) };
  if (vh - r.bottom > h + GAP) return { left: clampX(r.left + 16), top: r.bottom + GAP };
  if (r.top > h + GAP) return { left: clampX(r.left + 16), top: r.top - h - GAP };
  return { left: (vw - W) / 2, top: Math.max(12, (vh - h) / 2) };
}

export function Tour() {
  const isOpen = useOpen();
  const [step, setStep] = useState(0);
  const [rect, setRect] = useState<DOMRect>();
  const [pos, setPos] = useState<{ left: number; top: number }>();
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  const titleId = useId();
  const textId = useId();

  // First visit: open by itself, once the page has drawn. Not in automated browsers (the tests).
  useEffect(() => {
    if (seen() || navigator.webdriver) return;
    const t = window.setTimeout(() => setOpen(true), 800);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    opener.current = document.activeElement;
    setStep(0);
  }, [isOpen]);

  const s = STEPS[step]!;
  // Measure the target and place the card; again when the window changes size.
  useLayoutEffect(() => {
    if (!isOpen) return;
    const measure = () => {
      const el = targetOf(s);
      const r = el?.getBoundingClientRect();
      setRect(r);
      setPos(place(r, box.current?.offsetHeight ?? 220));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [isOpen, s]);

  useEffect(() => {
    if (isOpen) box.current?.focus();
  }, [isOpen, step]);

  if (!isOpen) return null;
  const close = () => {
    markSeen();
    setOpen(false);
    (opener.current as HTMLElement | null)?.focus?.();
  };
  const last = step === STEPS.length - 1;

  return (
    <>
      <div className="tour-shade" aria-hidden="true" onClick={close}>
        {rect && (
          <div
            className="tour-spot"
            style={{ left: rect.left - 4, top: rect.top - 4, width: rect.width + 8, height: rect.height + 8 }}
          />
        )}
      </div>
      <div
        ref={box}
        className="tour"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={textId}
        tabIndex={-1}
        style={pos ? { left: pos.left, top: pos.top, width: W } : { opacity: 0, width: W }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') close();
          else if (e.key === 'ArrowRight' && !last) setStep(step + 1);
          else if (e.key === 'ArrowLeft' && step > 0) setStep(step - 1);
          else if (e.key === 'Tab') {
            // Keep the focus in the tour while it's open.
            const items = [...(box.current?.querySelectorAll<HTMLElement>('button') ?? [])];
            const i = items.indexOf(document.activeElement as HTMLElement);
            const next = e.shiftKey
              ? i <= 0
                ? items.length - 1
                : i - 1
              : i === items.length - 1
                ? 0
                : i + 1;
            items[next]?.focus();
          } else return;
          e.preventDefault();
        }}
      >
        <p className="tour-count">
          Step {step + 1} of {STEPS.length}
        </p>
        <h2 id={titleId}>{s.title}</h2>
        <p id={textId}>{s.text}</p>
        <div className="tour-dots" aria-hidden="true">
          {STEPS.map((_, i) => (
            <span key={i} className={i === step ? 'on' : ''} />
          ))}
        </div>
        <div className="tour-actions">
          <button type="button" className="link-btn" onClick={close}>
            {last ? 'Close' : 'Skip the tour'}
          </button>
          <span className="tour-nav">
            {step > 0 && (
              <button type="button" className="btn" onClick={() => setStep(step - 1)}>
                Back
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => (last ? close() : setStep(step + 1))}
            >
              {last ? 'Done' : step === 0 ? 'Show me' : 'Next'}
            </button>
          </span>
        </div>
      </div>
    </>
  );
}
