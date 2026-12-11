import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement> & { size?: number };

function base({ size = 20, ...rest }: P) {
  return {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    ...rest,
  };
}

export const CheckIcon = (p: P) => (
  <svg {...base(p)} strokeWidth={3}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);
export const PinIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M9 4h6l-1 6 3 3H7l3-3-1-6z" />
    <path d="M12 13v7" />
  </svg>
);
export const CloseIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);
export const PencilIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M4 20l1-4.5L15.5 5a2.1 2.1 0 013 3L8 18.5 4 20z" />
    <path d="M13.5 7l3 3" />
  </svg>
);
/** A new page with a plus: Ask opens a new screen (the pencil is for changing the one you're on). */
export const NewPageIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8l-5-5z" />
    <path d="M14 3v5h5M12 11v6M9 14h6" />
  </svg>
);
/** A house with a plus: put this screen on home. */
export const HomeAddIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M3 11l9-7 9 7" />
    <path d="M5 10v10h14V10" />
    <path d="M12 12v6M9 15h6" />
  </svg>
);
export const ArrowUpIcon = (p: P) => (
  <svg {...base(p)} strokeWidth={2.5}>
    <path d="M12 19V5M5.5 11.5L12 5l6.5 6.5" />
  </svg>
);
/** A microphone: talk instead of typing. */
export const MicIcon = (p: P) => (
  <svg {...base(p)}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21M9 21h6" />
  </svg>
);
export const TimerIcon = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="13" r="8" />
    <path d="M12 9v4l2.5 2.5M9.5 2.5h5" />
  </svg>
);
export const PlusIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);
export const TrophyIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M8 4h8v5a4 4 0 01-8 0V4z" />
    <path d="M8 6H5a3 3 0 003 4M16 6h3a3 3 0 01-3 4M12 13v4M8.5 20h7M10 17h4" />
  </svg>
);
export const RefreshIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M20 11a8 8 0 10-2.3 5.7M20 5v6h-6" />
  </svg>
);
export const HeartPulseIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M20.5 8.5c0 5-8.5 11-8.5 11s-8.5-6-8.5-11A4.5 4.5 0 0112 6a4.5 4.5 0 018.5 2.5z" />
    <path d="M3.5 12h4l2-3 3 6 2-3h6" />
  </svg>
);
export const InfoIcon = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v6M12 7.5v.01" />
  </svg>
);
export const SparkIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" />
  </svg>
);
export const DumbbellIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M6.5 6.5v11M3.5 9v6M17.5 6.5v11M20.5 9v6M6.5 12h11" />
  </svg>
);
export const ChevronIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M9 6l6 6-6 6" />
  </svg>
);
export const SwapIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M7 4L3 8l4 4" />
    <path d="M3 8h14" />
    <path d="M17 12l4 4-4 4" />
    <path d="M21 16H7" />
  </svg>
);
export const BackIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M15 5l-7 7 7 7" />
  </svg>
);

// ── Pen doodles: the notebook's hand-drawn marks ──

/** A pen tick, drawn the way you'd tick a set in a paper log. */
export const PenTick = (p: P) => (
  <svg {...base(p)} strokeWidth={2.6} style={{ overflow: "visible", ...p.style }}>
    <path d="M2.8 12.6c1.9.8 3.6 3.1 5.2 6.6.3.7.8.7 1.2 0C12.6 11.9 17 6.4 23.6.8" />
  </svg>
);

/** A loose pen loop drawn around a value (a PR). Stretches to its box. */
export const PenCircle = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 100 60" preserveAspectRatio="none" fill="none" aria-hidden>
    <path
      d="M62 7C40 3 12 8 6 27c-5 17 20 28 48 27 27-1 42-11 40-26C92 12 70 3 40 8"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      vectorEffect="non-scaling-stroke"
    />
  </svg>
);

/** A quick five-point star, the margin mark for a new record. */
export const PenStar = (p: P) => (
  <svg {...base(p)} strokeWidth={2}>
    <path d="M12 3.2l2.5 5.6 6 .5-4.6 3.9 1.5 6-5.4-3.3-5.3 3.4 1.3-6.1L3.4 9.3l6.1-.5L12 3.2z" />
  </svg>
);

/** SVG filters shared by the whole app. `#rough` wobbles drawn outlines (never text), `#ink` the movement sketches. */
export function PaperDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden focusable="false">
      <filter id="rough" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="2" seed="3" />
        <feDisplacementMap in="SourceGraphic" scale="2.6" />
      </filter>
      <filter id="ink" x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence type="fractalNoise" baseFrequency="0.07" numOctaves="2" seed="5" />
        <feDisplacementMap in="SourceGraphic" scale="1.5" />
      </filter>
      <filter id="pencil" x="-2%" y="-10%" width="104%" height="120%">
        <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="2" seed="8" />
        <feDisplacementMap in="SourceGraphic" scale="1.6" />
      </filter>
    </svg>
  );
}
