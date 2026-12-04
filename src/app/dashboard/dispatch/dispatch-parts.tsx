"use client";

import { fill } from "@/lib/format";
import { formatVehicleNumber } from "@/lib/vehicles";
import { Icon } from "../_components/section";

// Pieces shared by the Outward and Inward screens.

/** Back button, title, and the step progress bar. */
export function StepHeader({
  title,
  subtitle,
  backLabel,
  onBack,
  steps,
  current,
  stepOf,
}: {
  title: string;
  subtitle: string;
  backLabel: string;
  onBack: () => void;
  steps: string[];
  current: number;
  stepOf: string;
}) {
  return (
    <header className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label={backLabel}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-accent-strong/60 bg-surface/70 transition hover:bg-accent/60"
        >
          <Icon name="arrowLeft" className="h-6 w-6" />
        </button>
        <div className="min-w-0">
          <h1 className="text-3xl leading-tight">{title}</h1>
          <p className="truncate text-sm text-muted">{subtitle}</p>
        </div>
      </div>
      <ol className={`grid gap-2 ${steps.length === 3 ? "grid-cols-3" : "grid-cols-2"}`} aria-label={fill(stepOf, { n: current + 1, total: steps.length })}>
        {steps.map((s, i) => (
          <li key={s} aria-current={i === current ? "step" : undefined} className="flex flex-col gap-1.5">
            <span className={`h-1.5 rounded-full transition-colors ${i <= current ? "bg-brand" : "bg-foreground/10"}`} />
            <span className={`text-xs font-medium ${i === current ? "text-foreground" : "text-muted"}`}>
              {i + 1}. {s}
            </span>
          </li>
        ))}
      </ol>
    </header>
  );
}

/** A vehicle to tap on the first step. Disabled ones show why (note). */
export function VehicleButton({
  number,
  typeLabel,
  detail,
  selected,
  disabled,
  badge,
  note,
  onClick,
}: {
  number: string;
  typeLabel: string | null;
  detail?: string;
  selected?: boolean;
  disabled?: boolean;
  badge?: string;
  note?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className="flex w-full items-center gap-3 rounded-2xl border border-accent-strong/60 bg-surface/80 p-4 text-left shadow-sm transition active:scale-[0.99] hover:border-foreground/40 disabled:cursor-not-allowed disabled:opacity-55 disabled:active:scale-100 aria-pressed:border-brand aria-pressed:ring-2 aria-pressed:ring-brand/30"
    >
      <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent/70 text-brand sm:h-12 sm:w-12">
        <Icon name="truck" className="h-5 w-5 sm:h-6 sm:w-6" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-2">
          <span className="text-lg font-semibold tabular-nums leading-snug">{formatVehicleNumber(number)}</span>
          {badge && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">{badge}</span>}
        </span>
        {(typeLabel || detail) && <span className="text-sm text-muted">{[typeLabel, detail].filter(Boolean).join(" · ")}</span>}
        {note && <span className="text-xs text-amber-800">{note}</span>}
      </span>
      {!disabled && <Icon name="arrowRight" className="h-5 w-5 shrink-0 text-muted" />}
    </button>
  );
}

/** The vehicle picked, shown above the later steps, with a way to change it. */
export function ChosenVehicle({
  number,
  typeLabel,
  detail,
  changeLabel,
  onChange,
}: {
  number: string;
  typeLabel: string | null;
  detail?: string;
  changeLabel: string;
  onChange: () => void;
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-accent/50 p-3" data-testid="dispatch-chosen-vehicle">
      <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-background text-brand">
        <Icon name="truck" className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold tabular-nums">{formatVehicleNumber(number)}</p>
        {(typeLabel || detail) && <p className="truncate text-xs text-muted">{[typeLabel, detail].filter(Boolean).join(" · ")}</p>}
      </div>
      <button type="button" onClick={onChange} className="h-10 shrink-0 rounded-xl bg-background px-3 text-sm font-medium transition hover:bg-surface">
        {changeLabel}
      </button>
    </div>
  );
}
