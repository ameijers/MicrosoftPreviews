// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { useRef } from 'react';
import { PANEL_LIMITS, setPanelWidth, usePanelWidths, type Panel } from '../panels';

const LABEL: Record<Panel, string> = { rail: 'Resize the filters panel', detail: 'Resize the details panel' };
const STEP = 16;

/**
 * A drag handle on the inner edge of a side panel. Pointer: drag; double-click resets. Keyboard: the
 * arrow keys move it, Home resets (a focusable separator, as in the WAI-ARIA window splitter pattern).
 */
export function PanelResizer({ panel }: { panel: Panel }) {
  const widths = usePanelWidths();
  const width = widths[panel];
  const { min, max, initial } = PANEL_LIMITS[panel];
  // The rail grows to the right, the detail panel to the left.
  const dir = panel === 'rail' ? 1 : -1;
  const drag = useRef<{ x: number; w: number } | undefined>(undefined);

  return (
    <div
      className={`resizer resizer-${panel}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={LABEL[panel]}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={width}
      aria-valuetext={`${width} pixels wide`}
      tabIndex={0}
      data-tip="Drag to make this panel wider or narrower. Double-click to reset. With the keyboard: arrow keys."
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, w: width };
        document.body.classList.add('resizing');
      }}
      onPointerMove={(e) => {
        if (drag.current) setPanelWidth(panel, drag.current.w + dir * (e.clientX - drag.current.x));
      }}
      onPointerUp={() => {
        drag.current = undefined;
        document.body.classList.remove('resizing');
      }}
      onPointerCancel={() => {
        drag.current = undefined;
        document.body.classList.remove('resizing');
      }}
      onDoubleClick={() => setPanelWidth(panel, initial)}
      onKeyDown={(e) => {
        const step = e.shiftKey ? STEP * 4 : STEP;
        if (e.key === 'ArrowRight') setPanelWidth(panel, width + dir * step);
        else if (e.key === 'ArrowLeft') setPanelWidth(panel, width - dir * step);
        else if (e.key === 'Home') setPanelWidth(panel, initial);
        else return;
        e.preventDefault();
      }}
    />
  );
}
