"use client";

import { useId, useState } from "react";

type Point = { label: string; value: number; display?: string };

/**
 * One series as columns (no legend: the card title names it). Hover, tap or
 * focus a column for its value; "Show table" lists every value.
 */
export function BarChart({ points, valueLabel, ariaLabel }: { points: Point[]; valueLabel: string; ariaLabel: string }) {
  const [active, setActive] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);
  const tableId = useId();
  const max = Math.max(1, ...points.map((p) => p.value));
  const top = niceTop(max);
  const show = (p: Point) => p.display ?? String(p.value);

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        {/* Gridlines: 0, half, top. */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 bottom-6 ml-8 flex flex-col justify-between">
          {[top, top / 2, 0].map((g) => (
            <div key={g} className="relative border-t border-foreground/10">
              <span className="absolute -top-2 -left-8 w-7 text-right text-[10px] tabular-nums text-muted">{fmtAxis(g)}</span>
            </div>
          ))}
        </div>

        <div role="img" aria-label={ariaLabel} className="ml-8 flex h-44 items-end gap-[2px] pb-6">
          {points.map((p, i) => (
            <button
              key={p.label}
              type="button"
              aria-label={`${p.label}: ${show(p)} ${valueLabel}`}
              onMouseEnter={() => setActive(i)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              onClick={() => setActive(i)}
              // Hit target is the whole column, taller than the bar itself.
              className="group relative flex h-full min-w-0 flex-1 items-end focus-visible:outline-none"
            >
              <span
                className={`block w-full rounded-t-[4px] transition-colors ${active === i ? "bg-foreground" : "bg-foreground/60 group-hover:bg-foreground"} group-focus-visible:ring-2 group-focus-visible:ring-accent-strong`}
                style={{ height: `${(p.value / top) * 100}%`, minHeight: p.value > 0 ? 3 : 0 }}
              />
              {active === i && (
                <span
                  role="tooltip"
                  className={`pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-lg border border-accent-strong/60 bg-background px-2.5 py-1.5 text-left text-xs shadow-md ${
                    i > points.length * 0.66 ? "right-0" : i < points.length * 0.33 ? "left-0" : "left-1/2 -translate-x-1/2"
                  }`}
                >
                  <span className="block text-muted">{p.label}</span>
                  <span className="block font-medium tabular-nums">
                    {show(p)} {valueLabel}
                  </span>
                </span>
              )}
            </button>
          ))}
        </div>
        <div aria-hidden className="ml-8 -mt-5 flex justify-between text-[10px] text-muted">
          <span>{points[0]?.label}</span>
          <span>{points.at(-1)?.label}</span>
        </div>
      </div>

      <button
        type="button"
        aria-expanded={showTable}
        aria-controls={tableId}
        onClick={() => setShowTable((v) => !v)}
        className="self-start text-sm text-muted underline-offset-4 hover:text-foreground hover:underline"
      >
        {showTable ? "Hide table" : "Show table"}
      </button>
      {showTable && (
        <div id={tableId} className="max-h-64 overflow-y-auto">
          <table className="w-full text-sm">
            <tbody>
              {points.map((p) => (
                <tr key={p.label} className="border-b border-foreground/5">
                  <td className="py-1.5 text-muted">{p.label}</td>
                  <td className="py-1.5 text-right tabular-nums">{show(p)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function niceTop(max: number): number {
  if (max <= 4) return 4;
  const mag = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= max) ?? 10 * mag;
  return step;
}

const fmtAxis = (v: number) => new Intl.NumberFormat("en-IN", { notation: v >= 10_000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(v);
