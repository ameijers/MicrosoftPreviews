// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
/** Icons from the design's mockups. All are decorative: the control around them carries the name. */
const svg = (size: number) => ({
  width: size,
  height: size,
  'aria-hidden': true as const,
  focusable: 'false' as const,
});

export const LogoIcon = () => (
  <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true" focusable="false">
    <circle cx="15" cy="15" r="12.5" fill="none" stroke="var(--accent)" strokeWidth="1.6" />
    <ellipse
      cx="15"
      cy="15"
      rx="13"
      ry="4.8"
      fill="none"
      stroke="var(--st-ga)"
      strokeWidth="1.6"
      transform="rotate(-28 15 15)"
    />
    <circle cx="15" cy="15" r="3.2" fill="var(--text)" />
  </svg>
);

export const QuarterIcon = () => (
  <svg {...svg(16)} viewBox="0 0 16 16">
    <rect x="1.5" y="2.5" width="13" height="11" rx="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
    <path d="M5.8 2.5v11M10.2 2.5v11" stroke="currentColor" strokeWidth="1.4" />
  </svg>
);

export const CompareIcon = () => (
  <svg {...svg(16)} viewBox="0 0 16 16">
    <rect
      x="1.5"
      y="2.5"
      width="5.5"
      height="11"
      rx="1.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
    />
    <rect
      x="9"
      y="2.5"
      width="5.5"
      height="11"
      rx="1.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
    />
  </svg>
);

export const TimelineIcon = ({ size = 16 }: { size?: number }) => (
  <svg {...svg(size)} viewBox="0 0 16 16">
    <path d="M2 4h7M5 8h9M3 12h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const RelationsIcon = ({ size = 16 }: { size?: number }) => (
  <svg {...svg(size)} viewBox="0 0 16 16">
    <circle cx="4" cy="4.5" r="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
    <circle cx="12" cy="6" r="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
    <circle cx="7" cy="12" r="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
    <path d="M5.9 5 10 5.6M5 6.3l1.3 3.9M10.7 7.6 8.4 10.6" stroke="currentColor" strokeWidth="1.4" />
  </svg>
);

/** Topics: three groups of dots. */
export const TopicsIcon = ({ size = 16 }: { size?: number }) => (
  <svg {...svg(size)} viewBox="0 0 16 16">
    <circle cx="4.5" cy="4.5" r="3" fill="none" stroke="currentColor" strokeWidth="1.4" />
    <circle cx="11.5" cy="5.5" r="2.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
    <circle cx="7" cy="11.5" r="3" fill="none" stroke="currentColor" strokeWidth="1.4" />
    <circle cx="4.5" cy="4.5" r="0.9" fill="currentColor" />
    <circle cx="11.5" cy="5.5" r="0.9" fill="currentColor" />
    <circle cx="7" cy="11.5" r="0.9" fill="currentColor" />
  </svg>
);

export const BellIcon = () => (
  <svg {...svg(16)} viewBox="0 0 16 16">
    <path
      d="M8 2.2a4 4 0 0 0-4 4v2.6L2.8 11h10.4L12 8.8V6.2a4 4 0 0 0-4-4ZM6.5 13a1.5 1.5 0 0 0 3 0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
  </svg>
);

export const SearchIcon = () => (
  <svg {...svg(16)} viewBox="0 0 16 16">
    <circle cx="7" cy="7" r="4.8" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <path d="m10.6 10.6 3.4 3.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export const BookmarkIcon = () => (
  <svg {...svg(14)} viewBox="0 0 14 14">
    <path
      d="M4 1.5h6a1 1 0 0 1 1 1v10l-4-2.6-4 2.6v-10a1 1 0 0 1 1-1Z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
  </svg>
);

export const ExportIcon = () => (
  <svg {...svg(14)} viewBox="0 0 14 14">
    <path
      d="M7 9V1.8M4 4.5l3-3 3 3M2 8.5v3h10v-3"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const CheckIcon = () => (
  <svg {...svg(10)} viewBox="0 0 10 10">
    <path
      d="M2 5.2 4.1 7.3 8 2.8"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const MinusIcon = () => (
  <svg {...svg(10)} viewBox="0 0 10 10">
    <path d="M2.2 5h5.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const CloseIcon = () => (
  <svg {...svg(10)} viewBox="0 0 10 10">
    <path d="m2.5 2.5 5 5m0-5-5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export const ChevronLeft = () => (
  <svg {...svg(14)} viewBox="0 0 14 14">
    <path
      d="M8.8 2.5 4.3 7l4.5 4.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const ChevronRight = ({ size = 14 }: { size?: number }) => (
  <svg {...svg(size)} viewBox="0 0 14 14">
    <path
      d="M5.2 2.5 9.7 7l-4.5 4.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const HideIcon = () => (
  <svg {...svg(16)} viewBox="0 0 16 16">
    <path
      d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8s-2.4 4.5-6.5 4.5S1.5 8 1.5 8Z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
    />
    <circle cx="8" cy="8" r="2" fill="none" stroke="currentColor" strokeWidth="1.3" />
    <path d="m2.5 13.5 11-11" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
  </svg>
);

export const ExternalIcon = () => (
  <svg {...svg(12)} viewBox="0 0 12 12">
    <path
      d="M5 2H2.5v7.5H10V7M7 1.5h3.5V5M10.5 1.5 5.5 6.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const XIcon = () => (
  <svg {...svg(12)} viewBox="0 0 12 12">
    <path d="m3 3 6 6m0-6-6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export const BellOffIcon = () => (
  <svg {...svg(16)} viewBox="0 0 16 16">
    <path
      d="M8 2.2a4 4 0 0 0-4 4v2.6L2.8 11h10.4L12 8.8V6.2a4 4 0 0 0-4-4ZM6.5 13a1.5 1.5 0 0 0 3 0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinejoin="round"
    />
    <path d="m2.5 13.5 11-11" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
  </svg>
);

export const WarnIcon = () => (
  <svg {...svg(14)} viewBox="0 0 14 14">
    <path
      d="M7 1.8 12.6 11.8H1.4Z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinejoin="round"
    />
    <path d="M7 5.5v3M7 10.2v.1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);

export const StatusChangeIcon = () => (
  <svg {...svg(14)} viewBox="0 0 14 14">
    <path
      d="M2 7h7M6.5 3.5 10 7l-3.5 3.5M12 2.5v9"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const CalendarIcon = () => (
  <svg {...svg(14)} viewBox="0 0 14 14">
    <rect
      x="1.8"
      y="2.8"
      width="10.4"
      height="9.4"
      rx="1.6"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
    />
    <path
      d="M1.8 5.8h10.4M4.6 1.6v2.4M9.4 1.6v2.4"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
    />
  </svg>
);

export const DocIcon = () => (
  <svg {...svg(14)} viewBox="0 0 14 14">
    <path
      d="M3 1.8h5.2L11 4.6v7.6H3Z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinejoin="round"
    />
    <path d="M5 7.2h4M5 9.4h4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
  </svg>
);

export const TickIcon = () => (
  <svg {...svg(14)} viewBox="0 0 14 14">
    <path
      d="M2 7.3 5 10.2 12 3.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const PlusIcon = () => (
  <svg {...svg(10)} viewBox="0 0 10 10">
    <path d="M2.2 5h5.6M5 2.2v5.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const ChevronDown = () => (
  <svg {...svg(12)} viewBox="0 0 12 12">
    <path d="M3 4.5 6 7.5l3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export const SunIcon = () => (
  <svg {...svg(16)} viewBox="0 0 16 16">
    <circle cx="8" cy="8" r="3" fill="none" stroke="currentColor" strokeWidth="1.4" />
    <path
      d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
  </svg>
);

export const MoonIcon = () => (
  <svg {...svg(16)} viewBox="0 0 16 16">
    <path
      d="M13.5 9.6A5.6 5.6 0 0 1 6.4 2.5a5.6 5.6 0 1 0 7.1 7.1Z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
  </svg>
);

export const HelpIcon = () => (
  <svg {...svg(16)} viewBox="0 0 16 16">
    <circle cx="8" cy="8" r="6.3" fill="none" stroke="currentColor" strokeWidth="1.4" />
    <path
      d="M6.2 6.3a1.9 1.9 0 0 1 3.7.5c0 1.3-1.9 1.6-1.9 2.8"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
    <circle cx="8" cy="11.6" r="0.85" fill="currentColor" />
  </svg>
);
