import type { CSSProperties } from "react";

// Radius loaders. One visual idea, three sizes: a radar sweep scanning your
// delivery radius, with shop "blips" lighting up as the beam passes them.
// Styles live in globals.css (.radar*, .route-progress*).

/** Blips on the big radar: [x%, y%] inside the dish, and the angle the beam
 *  reaches them at (so each one pings exactly when it's swept). */
const BLIPS: { x: number; y: number }[] = [
  { x: 72, y: 26 },
  { x: 80, y: 64 },
  { x: 34, y: 78 },
  { x: 22, y: 38 },
  { x: 55, y: 50 },
];

function blipDelay(x: number, y: number) {
  // Beam starts pointing up (12 o'clock) and turns clockwise.
  const deg = (Math.atan2(x - 50, -(y - 50)) * 180) / Math.PI;
  const turn = ((deg + 360) % 360) / 360;
  return `calc(var(--radar-period) * ${turn.toFixed(3)})`;
}

/** Full radar dish, for page and section loading. */
export function RadarLoader({ size = 132, className = "" }: { size?: number; className?: string }) {
  return (
    <div aria-hidden className={`radar ${className}`} style={{ width: size, height: size } as CSSProperties}>
      <span className="radar-ring" style={{ inset: "0%" }} />
      <span className="radar-ring" style={{ inset: "17%" }} />
      <span className="radar-ring" style={{ inset: "34%" }} />
      <span className="radar-cross" />
      <span className="radar-sweep" />
      {BLIPS.map((b, i) => (
        <span
          key={i}
          className="radar-blip"
          style={{ left: `${b.x}%`, top: `${b.y}%`, animationDelay: blipDelay(b.x, b.y) }}
        />
      ))}
      <span className="radar-core" />
    </div>
  );
}

/** Tiny radar for buttons and inline status. Inherits text colour. */
export function InlineLoader({ className = "" }: { className?: string }) {
  return (
    <span aria-hidden className={`radar-mini ${className}`}>
      <span className="radar-mini-sweep" />
      <span className="radar-mini-core" />
    </span>
  );
}

/** Radar with a shimmering caption, pinned to the centre of the viewport
 *  (regardless of where it's rendered); drop-in Suspense fallback.
 *  Clicks pass through so the top bar / drawer stay usable while loading. */
export function PageLoader({ label = "Loading" }: { label?: string; fullScreen?: boolean }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy
      className="pointer-events-none fixed inset-0 z-40 flex flex-col items-center justify-center gap-6"
    >
      <RadarLoader />
      <p className="loader-caption text-sm font-medium tracking-[0.25em] uppercase">
        {label}
        <span aria-hidden className="loader-dots">
          <span>.</span>
          <span>.</span>
          <span>.</span>
        </span>
      </p>
    </div>
  );
}
