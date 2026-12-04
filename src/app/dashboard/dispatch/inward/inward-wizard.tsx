"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useId, useState } from "react";
import { saveInward } from "@/lib/dispatch-actions";
import type { OpenDispatch } from "@/lib/dispatch-data";
import { RETURN_REASON_MAX, checkReturned, formatDateTime } from "@/lib/dispatch";
import { fill } from "@/lib/format";
import type { Dictionary } from "@/i18n/dictionaries";
import { Icon } from "../../_components/section";
import { BigButton, BottomBar, Empty, StepButton } from "../../_components/wizard";
import { ChosenVehicle, StepHeader, VehicleButton } from "../dispatch-parts";

type D = Dictionary["dashboard"];

/**
 * Inward bill, when a vehicle comes back:
 *   1. Vehicle  tap one of the vehicles that are out
 *   2. Returns  for each product that went out: how many came back (0 by
 *               default, "All back" in one tap) and, when some did, an
 *               optional reason. Save → stock goes down by what didn't come back.
 */
const STEPS = ["vehicle", "returns"] as const;
type Step = (typeof STEPS)[number];

type Entry = { returned: string; reason: string };

export function InwardWizard({ d, locale, storeName, trips, initialId }: { d: D; locale: string; storeName: string; trips: OpenDispatch[]; initialId: string | null }) {
  const t = d.dispatch;
  const w = t.inwardFlow;
  const router = useRouter();
  const searchParams = useSearchParams();

  // Opened from a trip's bill (?trip=…): start on that trip's returns.
  const [tripId, setTripId] = useState<string | null>(trips.some((tr) => tr.id === initialId) ? initialId : null);
  // itemId → what was typed.
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trip = trips.find((tr) => tr.id === tripId) ?? null;
  const wanted = searchParams.get("step");
  const step: Step = trip && (wanted === "returns" || initialId === tripId) ? "returns" : "vehicle";
  const stepIndex = STEPS.indexOf(step);
  const unitOf = (u: OpenDispatch["items"][number]["unit"]) => (u ? d.products.units[u] : "");

  const lines = (trip?.items ?? []).map((it) => {
    const e = entries[it.id] ?? { returned: "", reason: "" };
    const returned = e.returned === "" ? 0 : Number(e.returned);
    return { ...it, entry: e, returned, ok: checkReturned(returned, it.out) && e.reason.length <= RETURN_REASON_MAX };
  });
  const allOk = lines.every((l) => l.ok);
  const totalOut = lines.reduce((a, l) => a + l.out, 0);
  const totalBack = lines.reduce((a, l) => a + (l.ok ? l.returned : 0), 0);

  function choose(id: string) {
    if (id !== tripId) setEntries({});
    setTripId(id);
    setError(null);
    window.history.pushState(null, "", "?step=returns");
    window.scrollTo({ top: 0 });
  }
  const goBack = () => {
    setError(null);
    if (wanted) window.history.back();
    else router.push("/dashboard/dispatch");
  };
  const changeVehicle = () => {
    setError(null);
    if (wanted) window.history.back();
    else {
      // Came straight from a bill: there's no vehicle step in history yet.
      setTripId(null);
      router.replace("/dashboard/dispatch/inward");
    }
  };

  function setEntry(id: string, patch: Partial<Entry>) {
    setError(null);
    setEntries((all) => {
      const cur = all[id] ?? { returned: "", reason: "" };
      const next = { ...cur, ...patch };
      if (patch.returned !== undefined) next.returned = patch.returned.replace(/\D/g, "").slice(0, 6);
      return { ...all, [id]: next };
    });
  }
  function bump(id: string, out: number, delta: number) {
    const cur = Number(entries[id]?.returned || 0);
    setEntry(id, { returned: String(Math.min(out, Math.max(0, cur + delta))) });
  }

  async function save() {
    if (!trip) return;
    if (!allOk) return setError(lines.some((l) => l.entry.reason.length > RETURN_REASON_MAX) ? t.errors.reason : t.errors.returned);
    setError(null);
    setPending(true);
    try {
      const result = await saveInward({
        dispatchId: trip.id,
        items: lines.map((l) => ({ itemId: l.id, returned: String(l.returned), reason: l.returned > 0 ? l.entry.reason : "" })),
      });
      if (result.ok) {
        router.replace(`/dashboard/dispatch/${result.id}?saved=1`);
        return;
      }
      setError(result.error === "invalid_input" ? (result.field === "items" ? t.errors.returned : t.errors[result.field]) : t.errors[result.error]);
      setPending(false);
    } catch {
      setError(t.errors.failed);
      setPending(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 pb-2" data-testid="inward-wizard" data-step={step}>
      <StepHeader
        title={w.title}
        subtitle={storeName}
        backLabel={t.back}
        onBack={goBack}
        steps={STEPS.map((s) => w.steps[s])}
        current={stepIndex}
        stepOf={t.stepOf}
      />

      {step === "vehicle" && (
        <section aria-labelledby="inward-vehicle-title" className="flex flex-col gap-4">
          <h2 id="inward-vehicle-title" className="text-2xl">
            {w.vehicleTitle}
          </h2>
          {trips.length === 0 ? (
            <Empty text={w.vehicleEmpty} />
          ) : (
            <ul className="flex flex-col gap-2.5" data-testid="inward-vehicles">
              {trips.map((tr) => (
                <li key={tr.id}>
                  <VehicleButton
                    number={tr.vehicleNumber}
                    typeLabel={fill(t.number, { number: tr.number })}
                    detail={fill(t.leftAt, { time: formatDateTime(locale, tr.outAt) })}
                    badge={tr.items.length === 1 ? t.productsOne : fill(t.products, { n: tr.items.length })}
                    selected={tr.id === tripId}
                    onClick={() => choose(tr.id)}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {step === "returns" && trip && (
        <>
          <ChosenVehicle
            number={trip.vehicleNumber}
            typeLabel={fill(t.number, { number: trip.number })}
            detail={fill(t.leftAt, { time: formatDateTime(locale, trip.outAt) })}
            changeLabel={t.change}
            onChange={changeVehicle}
          />
          <section aria-labelledby="inward-returns-title" className="flex flex-col gap-4">
            <div>
              <h2 id="inward-returns-title" className="text-2xl">
                {w.returnsTitle}
              </h2>
              <p className="mt-1 text-sm text-muted">{w.returnsHint}</p>
            </div>
            <ul className="flex flex-col gap-3" data-testid="inward-items">
              {lines.map((l) => (
                <ReturnCard
                  key={l.id}
                  d={d}
                  name={l.name}
                  unit={unitOf(l.unit)}
                  out={l.out}
                  entry={l.entry}
                  returned={l.returned}
                  ok={l.ok}
                  onReturned={(v) => setEntry(l.id, { returned: v })}
                  onStep={(delta) => bump(l.id, l.out, delta)}
                  onReason={(v) => setEntry(l.id, { reason: v })}
                />
              ))}
            </ul>
            <p className="rounded-2xl bg-accent/50 px-4 py-3 text-sm">{fill(w.stockNote, { n: totalOut - totalBack })}</p>
          </section>
          {error && (
            <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-base text-red-700">
              {error}
            </p>
          )}
          <BottomBar>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted">{trip.items.length === 1 ? t.productsOne : fill(t.products, { n: trip.items.length })}</p>
              <p className="truncate text-xl font-semibold tabular-nums">{fill(w.totals, { out: totalOut, back: totalBack })}</p>
            </div>
            <BigButton onClick={save} disabled={pending} busy={pending} testId="inward-save">
              {pending ? w.pending : w.submit}
              {!pending && <Icon name="check" className="h-5 w-5" />}
            </BigButton>
          </BottomBar>
        </>
      )}
    </div>
  );
}

function ReturnCard({
  d,
  name,
  unit,
  out,
  entry,
  returned,
  ok,
  onReturned,
  onStep,
  onReason,
}: {
  d: D;
  name: string;
  unit: string;
  out: number;
  entry: Entry;
  returned: number;
  ok: boolean;
  onReturned: (v: string) => void;
  onStep: (delta: number) => void;
  onReason: (v: string) => void;
}) {
  const w = d.dispatch.inwardFlow;
  const uid = useId();
  const unitText = unit ? ` ${unit.toLowerCase()}` : "";
  const over = !Number.isNaN(returned) && returned > out;

  return (
    <li className={`flex flex-col gap-3 rounded-2xl border bg-surface/80 p-4 shadow-sm ${returned > 0 && ok ? "border-brand/60" : "border-accent-strong/60"}`} data-testid="inward-item">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-lg font-semibold leading-snug">{name}</p>
          <p className="text-sm text-muted">
            {fill(w.wentOut, { n: out })}
            {unitText}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onReturned(String(out))}
          disabled={returned === out}
          className="h-9 shrink-0 rounded-full border border-accent-strong/80 px-3 text-sm font-medium text-brand transition hover:bg-accent/50 disabled:opacity-40"
        >
          {w.allBack}
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2" role="group" aria-labelledby={`${uid}-r`}>
          <span id={`${uid}-r`} className="sr-only">
            {w.returned} {name}
          </span>
          <StepButton label={d.dispatch.outwardFlow.less} icon="minus" onClick={() => onStep(-1)} />
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            value={entry.returned}
            placeholder="0"
            onChange={(e) => onReturned(e.target.value)}
            onFocus={(e) => e.currentTarget.select()}
            aria-label={`${w.returned} ${name}`}
            aria-invalid={over ? true : undefined}
            aria-describedby={`${uid}-hint`}
            data-testid="inward-returned"
            className="h-14 w-24 rounded-xl border border-accent-strong/80 bg-background text-center text-2xl font-semibold tabular-nums outline-none focus:border-foreground focus:ring-4 focus:ring-accent/70 aria-invalid:border-red-600"
          />
          <StepButton label={d.dispatch.outwardFlow.more} icon="plus" onClick={() => onStep(1)} />
        </div>
        <p id={`${uid}-hint`} className={`text-sm ${over ? "text-red-700" : "text-muted"}`} role={over ? "alert" : undefined}>
          {over ? d.dispatch.errors.returned : `${fill(w.used, { n: out - returned })}${unitText}`}
        </p>
      </div>

      {/* Why it came back: optional, only when something did. */}
      {returned > 0 && !over && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${uid}-reason`} className="text-sm font-medium">
            {w.reason}
          </label>
          <input
            id={`${uid}-reason`}
            type="text"
            value={entry.reason}
            maxLength={RETURN_REASON_MAX}
            onChange={(e) => onReason(e.target.value)}
            placeholder={w.reasonPlaceholder}
            data-testid="inward-reason"
            className="h-11 w-full rounded-xl border border-accent-strong/60 bg-surface px-3 text-base outline-none transition placeholder:text-muted focus:border-foreground/60 focus:ring-2 focus:ring-accent/60"
          />
        </div>
      )}
    </li>
  );
}
