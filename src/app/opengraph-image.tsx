import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

// Link-preview card for every page (WhatsApp, Slack, X, LinkedIn…). X reuses
// it automatically. Rendered once at build time. Colours mirror the light
// theme in globals.css; the small mark is app/icon.svg; the dish is the radar
// loader (src/components/loader.tsx) frozen mid-sweep. Fonts are Latin
// subsets of the site fonts (next/og can't read next/font's woff2).

export const alt = "Radius.ai: run your distribution business from one place";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const TAGLINE = "Run your distribution business from one place.";
const FEATURES = ["Stock", "Deliveries", "Billing", "Payments"];

const C = {
  background: "#faf8f3",
  foreground: "#1f3a2b",
  accent: "#cfe9d6",
  accentStrong: "#8fcf9f",
  muted: "#5b6f62",
  brand: "#2f7d52",
  surface: "#ffffff",
};

const fromRoot = (path: string) => readFile(join(process.cwd(), path));

const [serif, serifItalic, sans, sansMedium, markSvg] = await Promise.all([
  fromRoot("src/assets/fonts/InstrumentSerif-Regular.ttf"),
  fromRoot("src/assets/fonts/InstrumentSerif-Italic.ttf"),
  fromRoot("src/assets/fonts/Inter-Regular.ttf"),
  fromRoot("src/assets/fonts/Inter-Medium.ttf"),
  fromRoot("src/app/icon.svg"),
]);

const svgSrc = (svg: string | Buffer) =>
  `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

// ---------- Backdrop: glow + radar dish, one full-canvas SVG ----------

const CX = 940; // dish centre
const CY = 315;
const R = 236; // outer ring radius
const BEAM = 58; // beam angle, degrees clockwise from 12 o'clock
const TRAIL = 95; // fading sweep behind the beam, degrees

const at = (r: number, deg: number) => {
  const a = (deg * Math.PI) / 180;
  return `${(CX + r * Math.sin(a)).toFixed(2)} ${(CY - r * Math.cos(a)).toFixed(2)}`;
};
const wedge = (from: number, to: number) =>
  `M${CX} ${CY}L${at(R, from)}A${R} ${R} 0 0 1 ${at(R, to)}Z`;

// Shops on the map: angle (deg) and distance (share of R). Brightness follows
// how recently the beam passed them, as in the animated loader.
const BLIPS = [
  { deg: 34, r: 0.62 },
  { deg: 2, r: 0.86 },
  { deg: -24, r: 0.4 },
  { deg: 128, r: 0.74 },
  { deg: 205, r: 0.52 },
  { deg: 262, r: 0.82 },
];

function backdropSvg() {
  // SVG has no conic gradient. Stack wedges that all end at the beam, each
  // adding a little opacity, so the sweep fades in towards the beam (ease-in,
  // like the loader's conic stops). Stacked rather than side by side: adjacent
  // translucent wedges leave hairline seams where their edges meet.
  const STEPS = 60;
  const target = (k: number) => 0.5 * (k / STEPS) ** 2.4; // opacity reached at step k
  let sweep = "";
  for (let k = 1; k <= STEPS; k++) {
    const step = 1 - (1 - target(k)) / (1 - target(k - 1));
    const from = BEAM - TRAIL + (TRAIL * (k - 1)) / STEPS;
    sweep += `<path d="${wedge(from, BEAM)}" fill="${C.brand}" fill-opacity="${step.toFixed(4)}"/>`;
  }

  let blips = "";
  for (const b of BLIPS) {
    const age = (((BEAM - b.deg) % 360) + 360) % 360; // degrees since swept
    const life = Math.max(0, 1 - age / 300);
    const [x, y] = at(b.r * R, b.deg).split(" ");
    if (age < 70) {
      const ping = 1 - age / 70;
      blips += `<circle cx="${x}" cy="${y}" r="17" fill="none" stroke="${C.brand}" stroke-width="2" stroke-opacity="${(0.7 * ping).toFixed(2)}"/>`;
      blips += `<circle cx="${x}" cy="${y}" r="29" fill="none" stroke="${C.brand}" stroke-width="1.5" stroke-opacity="${(0.3 * ping).toFixed(2)}"/>`;
    }
    blips += `<circle cx="${x}" cy="${y}" r="7" fill="${C.foreground}" fill-opacity="${(0.2 + 0.8 * life).toFixed(2)}"/>`;
  }

  const ring = (r: number) =>
    `<circle cx="${CX}" cy="${CY}" r="${r}" fill="none" stroke="${C.brand}" stroke-opacity=".35" stroke-width="1.5" stroke-dasharray="6 7"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}" viewBox="0 0 ${size.width} ${size.height}">
  <defs>
    <radialGradient id="glow">
      <stop offset="0" stop-color="${C.accent}" stop-opacity=".95"/>
      <stop offset=".55" stop-color="${C.accent}" stop-opacity=".45"/>
      <stop offset="1" stop-color="${C.accent}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="disc">
      <stop offset="0" stop-color="${C.accent}"/>
      <stop offset=".76" stop-color="${C.accent}" stop-opacity=".4"/>
      <stop offset="1" stop-color="${C.accent}" stop-opacity="0"/>
    </radialGradient>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="18"/>
    </filter>
  </defs>
  <circle cx="${CX}" cy="${CY}" r="${R * 1.9}" fill="url(#glow)"/>
  <ellipse cx="${CX}" cy="${CY + 30}" rx="${R - 30}" ry="${R - 40}" fill="${C.foreground}" fill-opacity=".22" filter="url(#shadow)"/>
  <circle cx="${CX}" cy="${CY}" r="${R}" fill="${C.background}"/>
  <circle cx="${CX}" cy="${CY}" r="${R}" fill="url(#disc)"/>
  ${sweep}
  ${ring(R * 0.66)}${ring(R * 0.32)}
  <path d="M${CX - R} ${CY}H${CX + R}M${CX} ${CY - R}V${CY + R}" stroke="${C.brand}" stroke-opacity=".18" stroke-width="1.5"/>
  <circle cx="${CX}" cy="${CY}" r="${R}" fill="none" stroke="${C.accentStrong}" stroke-width="2"/>
  <path d="M${CX} ${CY}L${at(R, BEAM)}" stroke="${C.brand}" stroke-width="3" stroke-linecap="round"/>
  ${blips}
  <circle cx="${CX}" cy="${CY}" r="19" fill="none" stroke="${C.brand}" stroke-opacity=".4" stroke-width="4"/>
  <circle cx="${CX}" cy="${CY}" r="12" fill="${C.foreground}" stroke="${C.background}" stroke-width="5"/>
</svg>`;
}

const BACKDROP_SRC = svgSrc(backdropSvg());
const MARK_SRC = svgSrc(markSvg);

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          position: "relative",
          background: C.background,
          color: C.foreground,
          fontFamily: "Inter",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={BACKDROP_SRC}
          alt=""
          width={size.width}
          height={size.height}
          style={{ position: "absolute", left: 0, top: 0 }}
        />

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            height: "100%",
            padding: "64px 0 64px 80px",
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={MARK_SRC} alt="" width={64} height={64} />

          <div style={{ display: "flex", flexDirection: "column" }}>
            <div
              style={{
                display: "flex",
                fontFamily: "Instrument Serif",
                fontSize: 176,
                lineHeight: 1,
                letterSpacing: -4,
              }}
            >
              <span>Radius</span>
              <span style={{ fontStyle: "italic", color: C.brand }}>.ai</span>
            </div>
            <div style={{ marginTop: 18, maxWidth: 540, fontSize: 36, lineHeight: 1.35, color: C.muted }}>
              {TAGLINE}
            </div>
          </div>

          <div style={{ display: "flex", gap: 12 }}>
            {FEATURES.map((feature) => (
              <div
                key={feature}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "10px 20px 10px 16px",
                  borderRadius: 9999,
                  background: C.surface,
                  border: `1.5px solid ${C.accent}`,
                  fontSize: 22,
                  fontWeight: 500,
                }}
              >
                <div style={{ width: 9, height: 9, borderRadius: 9999, background: C.brand }} />
                {feature}
              </div>
            ))}
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Instrument Serif", data: serif, style: "normal", weight: 400 },
        { name: "Instrument Serif", data: serifItalic, style: "italic", weight: 400 },
        { name: "Inter", data: sans, style: "normal", weight: 400 },
        { name: "Inter", data: sansMedium, style: "normal", weight: 500 },
      ],
    },
  );
}
