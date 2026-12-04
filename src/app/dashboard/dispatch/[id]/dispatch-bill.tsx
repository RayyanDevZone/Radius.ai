"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { cancelOutward } from "@/lib/dispatch-actions";
import type { DispatchBill } from "@/lib/dispatch-data";
import { formatDateTime } from "@/lib/dispatch";
import { formatVehicleNumber } from "@/lib/vehicles";
import type { Dictionary } from "@/i18n/dictionaries";
import { InlineLoader } from "@/components/loader";
import { Icon } from "../../_components/section";

type D = Dictionary["dashboard"];

/**
 * A trip's bill. While the vehicle is out it is the outward bill (what was
 * loaded); once it's back it is the inward bill (out / back / used, with
 * reasons). Print prints only the bill card.
 */
export function DispatchBillView({ d, locale, bill, saved }: { d: D; locale: string; bill: DispatchBill; saved: boolean }) {
  const t = d.dispatch;
  const b = t.bill;
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isOut = bill.status === "out";
  const unitOf = (u: DispatchBill["items"][number]["unit"]) => (u ? d.products.units[u] : "");
  const totalOut = bill.items.reduce((a, i) => a + i.out, 0);
  const totalBack = bill.items.reduce((a, i) => a + (i.returned ?? 0), 0);

  async function cancel() {
    setCancelling(true);
    setError(null);
    try {
      const result = await cancelOutward(bill.id);
      if (result.ok) {
        router.replace("/dashboard/dispatch");
        router.refresh();
        return;
      }
      setError(t.errors[result.error]);
    } catch {
      setError(t.errors.failed);
    }
    setCancelling(false);
    setConfirming(false);
  }

  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col gap-5" data-testid="dispatch-bill-screen">
      {/* Print only the bill card. */}
      <style>{`@media print {
        body * { visibility: hidden !important; }
        #dispatch-bill, #dispatch-bill * { visibility: visible !important; }
        #dispatch-bill { position: absolute; inset: 0 auto auto 0; width: 100%; box-shadow: none !important; }
      }`}</style>

      <Link href="/dashboard/dispatch" className="inline-flex items-center gap-1.5 self-start rounded-full py-1 text-sm text-muted transition hover:text-foreground">
        <Icon name="arrowLeft" className="h-4 w-4" />
        {b.allBills}
      </Link>

      {saved && (
        <p role="status" className="flex items-center gap-2 rounded-2xl bg-accent/70 px-4 py-3 font-medium">
          <Icon name="check" className="h-5 w-5 text-brand" />
          {b.saved} · {isOut ? b.outwardTitle : b.inwardTitle} #{bill.number}
        </p>
      )}

      <article id="dispatch-bill" className="overflow-hidden rounded-3xl border border-accent-strong/60 bg-surface shadow-sm" data-testid="dispatch-bill">
        <header className="flex items-start justify-between gap-4 bg-foreground px-5 py-5 text-background sm:px-6">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-background/70">{isOut ? b.outwardTitle : b.inwardTitle}</p>
            <p className="mt-1 text-2xl font-semibold">{bill.business}</p>
            <p className="text-sm text-background/80">
              {bill.store.name}
              {bill.store.address ? ` · ${bill.store.address}` : ""}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-2xl font-semibold tabular-nums">#{bill.number}</p>
            <span className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${isOut ? "bg-amber-300 text-amber-950" : "bg-background/20"}`}>
              {t.status[bill.status]}
            </span>
          </div>
        </header>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-b border-foreground/10 px-5 py-4 text-sm sm:grid-cols-3 sm:px-6">
          <Meta label={b.vehicle} value={formatVehicleNumber(bill.vehicleNumber)} extra={bill.vehicleType ? d.vehicles.types[bill.vehicleType] : undefined} />
          <Meta label={b.leftAt} value={formatDateTime(locale, bill.outAt)} extra={bill.outBy ? `${b.by} ${bill.outBy}` : undefined} />
          {bill.returnedAt && <Meta label={b.backAt} value={formatDateTime(locale, bill.returnedAt)} extra={bill.returnedBy ? `${b.by} ${bill.returnedBy}` : undefined} />}
        </dl>

        <div className="px-3 py-3 sm:px-4">
          {isOut ? (
            <table className="w-full text-left">
              <thead>
                <tr className="text-xs font-bold uppercase tracking-[0.12em] text-muted">
                  <th className="px-2 py-2 font-bold">{b.product}</th>
                  <th className="px-2 py-2 text-right font-bold">{b.qty}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-dashed divide-foreground/15">
                {bill.items.map((i, n) => (
                  <tr key={n}>
                    <td className="px-2 py-3 font-medium">
                      {n + 1}. {i.name}
                    </td>
                    <td className="px-2 py-3 text-right font-semibold tabular-nums">
                      {i.out} <span className="text-sm font-normal text-muted">{unitOf(i.unit)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-foreground/15 font-semibold">
                  <td className="px-2 py-3">{b.total}</td>
                  <td className="px-2 py-3 text-right tabular-nums">{totalOut}</td>
                </tr>
              </tfoot>
            </table>
          ) : (
            <table className="w-full text-left">
              <thead>
                <tr className="text-xs font-bold uppercase tracking-[0.12em] text-muted">
                  <th className="px-2 py-2 font-bold">{b.product}</th>
                  <th className="px-2 py-2 text-right font-bold">{b.out}</th>
                  <th className="px-2 py-2 text-right font-bold">{b.back}</th>
                  <th className="px-2 py-2 text-right font-bold">{b.used}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-dashed divide-foreground/15">
                {bill.items.map((i, n) => {
                  const back = i.returned ?? 0;
                  return (
                    <tr key={n} className="align-top">
                      <td className="px-2 py-3">
                        <p className="font-medium">
                          {n + 1}. {i.name}
                        </p>
                        {i.unit && <p className="text-xs text-muted">{unitOf(i.unit)}</p>}
                        {i.reason && (
                          <p className="mt-1 text-sm text-amber-900">
                            {b.reason}: {i.reason}
                          </p>
                        )}
                      </td>
                      <td className="px-2 py-3 text-right tabular-nums">{i.out}</td>
                      <td className={`px-2 py-3 text-right tabular-nums ${back > 0 ? "font-semibold text-brand" : "text-muted"}`}>{back}</td>
                      <td className="px-2 py-3 text-right font-semibold tabular-nums">{i.out - back}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-foreground/15 font-semibold">
                  <td className="px-2 py-3">{b.total}</td>
                  <td className="px-2 py-3 text-right tabular-nums">{totalOut}</td>
                  <td className="px-2 py-3 text-right tabular-nums">{totalBack}</td>
                  <td className="px-2 py-3 text-right tabular-nums">{totalOut - totalBack}</td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>
        {isOut && <p className="mx-5 mb-5 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-950 sm:mx-6">{b.stillOut}</p>}
      </article>

      {error && (
        <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-base text-red-700">
          {error}
        </p>
      )}

      <div className="flex flex-col gap-2.5">
        {isOut && (
          <Link
            href={`/dashboard/dispatch/inward?trip=${bill.id}`}
            data-testid="dispatch-inward-now"
            className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-foreground text-lg font-medium text-background shadow-[0_8px_30px_-10px_rgba(31,58,43,0.5)] transition active:scale-[0.99]"
          >
            <Icon name="arrowLeft" className="h-5 w-5" />
            {b.inwardNow}
          </Link>
        )}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => window.print()}
            data-testid="dispatch-print"
            className="flex h-12 items-center justify-center gap-2 rounded-full border border-accent-strong/70 bg-surface/70 text-base font-medium transition hover:bg-accent/50"
          >
            <Icon name="printer" className="h-5 w-5" />
            {b.print}
          </button>
          <Link
            href="/dashboard/dispatch/outward"
            className="flex h-12 items-center justify-center gap-2 rounded-full border border-accent-strong/70 bg-surface/70 text-base font-medium transition hover:bg-accent/50"
          >
            <Icon name="plus" className="h-5 w-5" />
            {b.newOutward}
          </Link>
        </div>

        {/* Cancelling is only possible before the inward bill (stock hasn't changed yet). */}
        {isOut &&
          (!confirming ? (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              data-testid="dispatch-cancel"
              className="mt-2 h-11 self-center rounded-full px-4 text-sm font-medium text-red-700 transition hover:bg-red-50"
            >
              {b.cancel}
            </button>
          ) : (
            <div role="alertdialog" aria-labelledby="dispatch-cancel-text" className="mt-2 flex flex-col gap-3 rounded-2xl border border-red-200 bg-red-50 p-4">
              <p id="dispatch-cancel-text" className="text-sm text-red-900">
                {b.cancelConfirm}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={cancel}
                  disabled={cancelling}
                  aria-busy={cancelling || undefined}
                  data-testid="dispatch-cancel-confirm"
                  className="flex h-11 items-center gap-2 rounded-full bg-red-700 px-4 text-sm font-medium text-white transition hover:bg-red-800 disabled:opacity-60"
                >
                  {cancelling && <InlineLoader />}
                  {b.cancel}
                </button>
                <button type="button" onClick={() => setConfirming(false)} className="h-11 rounded-full px-4 text-sm font-medium transition hover:bg-red-100">
                  {b.cancelKeep}
                </button>
              </div>
            </div>
          ))}
      </div>
    </section>
  );
}

function Meta({ label, value, extra }: { label: string; value: string; extra?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs uppercase tracking-[0.12em] text-muted">{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
      {extra && <dd className="truncate text-xs text-muted">{extra}</dd>}
    </div>
  );
}
