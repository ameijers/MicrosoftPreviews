// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { useEffect, useState } from 'react';

const TIP_ID = 'app-tip';
/** Hover this long before the bubble shows, so moving the mouse across the page doesn't flash bubbles. */
const HOVER_DELAY_MS = 350;
const MARGIN = 10;

interface Tip {
  text: string;
  x: number;
  y: number;
  above: boolean;
}

/**
 * One explanation bubble for the whole app. Any element with a `data-tip` attribute gets it: on hover
 * (after a short pause) and on keyboard focus, so it also works without a mouse. Escape, a click or
 * scrolling closes it. While it shows, the element is described by it for screen readers, unless the
 * text only repeats the element's own name.
 */
export function TooltipLayer() {
  const [tip, setTip] = useState<Tip>();

  useEffect(() => {
    let timer: number | undefined;
    let current: HTMLElement | null = null;
    // The element just clicked: no bubble on it again until the mouse has been somewhere else.
    let quiet: HTMLElement | null = null;

    const describe = (el: HTMLElement, on: boolean) => {
      const ids = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((x) => x && x !== TIP_ID);
      if (on) ids.push(TIP_ID);
      if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
      else el.removeAttribute('aria-describedby');
    };
    const hide = () => {
      window.clearTimeout(timer);
      if (current) describe(current, false);
      current = null;
      setTip(undefined);
    };
    const show = (el: HTMLElement, delay: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const text = el.dataset.tip?.trim();
        if (!text || !el.isConnected) return;
        if (current && current !== el) describe(current, false);
        current = el;
        const name = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim();
        if (name.toLowerCase() !== text.toLowerCase()) describe(el, true);
        const r = el.getBoundingClientRect();
        const above = r.bottom + 130 > window.innerHeight;
        setTip({
          text,
          x: Math.min(Math.max(r.left + r.width / 2, 150 + MARGIN), window.innerWidth - 150 - MARGIN),
          y: above ? r.top - 8 : r.bottom + 8,
          above,
        });
      }, delay);
    };
    const target = (e: Event) => (e.target as Element | null)?.closest?.<HTMLElement>('[data-tip]') ?? null;

    const onOver = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const el = target(e);
      if (el && el === quiet) return;
      quiet = null;
      if (el === current) return;
      if (el) show(el, HOVER_DELAY_MS);
      else hide();
    };
    const onFocus = (e: FocusEvent) => {
      const el = target(e);
      if (el && el.matches(':focus-visible')) show(el, 0);
      else hide();
    };
    // Scrolling moves the element away from a bubble that shows; one still waiting to show is placed when it does.
    const onScroll = () => {
      if (current) hide();
    };
    const onDown = (e: PointerEvent) => {
      quiet = target(e);
      hide();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };
    document.addEventListener('pointerover', onOver);
    document.addEventListener('focusin', onFocus);
    document.addEventListener('focusout', hide);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('blur', hide);
    return () => {
      hide();
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('blur', hide);
    };
  }, []);

  if (!tip) return null;
  return (
    <div
      id={TIP_ID}
      role="tooltip"
      className={`tip${tip.above ? ' tip-above' : ''}`}
      style={{ left: tip.x, top: tip.y }}
    >
      {tip.text}
    </div>
  );
}
