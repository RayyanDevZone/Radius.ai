import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getPageContext } from "@/lib/auth-context";
import { formatDateTime } from "@/lib/dispatch";
import { listDispatches, listOpenDispatches } from "@/lib/dispatch-data";
import { countFormatter, fill } from "@/lib/format";
import { getStoreSelection } from "@/lib/selected-store";
import { formatVehicleNumber } from "@/lib/vehicles";
import { getI18n } from "@/i18n/server";
import { EmptyState, Icon, type IconName } from "../_components/section";
import { PageLoader } from "@/components/loader";

/**
 * Dispatch bills (owner only): Outward when a vehicle leaves the godown
 * loaded, Inward when it comes back. Below: the vehicles out now and the
 * latest bills.
 */
async function DispatchContent() {
  const ctx = await getPageContext();
  if (ctx.role !== "owner") redirect("/dashboard");
  const [{ locale, t }, { selected }, trips, open] = await Promise.all([getI18n(), getStoreSelection(), listDispatches(), listOpenDispatches()]);
  const d = t.dashboard.dispatch;
  const count = countFormatter(locale);

  if (!selected) {
    return (
      <section className="mx-auto flex max-w-2xl flex-col gap-5">
        <h1 className="text-3xl">{d.title}</h1>
        <EmptyState title={d.errors.no_store} icon={<Icon name="store" className="h-7 w-7" />} />
      </section>
    );
  }

  // Every trip still out (not only the latest ones listed below).
  const out = open.map((tr) => ({ ...tr, products: tr.items.length, out: tr.items.reduce((a, i) => a + i.out, 0) }));

  return (
    <section aria-labelledby="dispatch-title" className="mx-auto flex w-full max-w-2xl flex-col gap-6" data-testid="dispatch-home">
      <header>
        <h1 id="dispatch-title" className="text-3xl sm:text-4xl">
          {d.title}
        </h1>
        <p className="mt-1 text-sm text-muted">{d.intro}</p>
      </header>

      {/* Outward first, Inward second. */}
      <div className="grid grid-cols-2 gap-3">
        <BigTile href="/dashboard/dispatch/outward" icon="arrowRight" title={d.outward.title} hint={d.outward.hint} testId="dispatch-outward" primary />
        <BigTile
          href="/dashboard/dispatch/inward"
          icon="arrowLeft"
          title={d.inward.title}
          hint={d.inward.hint}
          badge={out.length > 0 ? count.format(out.length) : undefined}
          testId="dispatch-inward"
        />
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="text-xl">{d.outNow}</h2>
        {out.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-foreground/20 px-4 py-5 text-center text-sm text-muted">{d.outNowNone}</p>
        ) : (
          <ul className="flex flex-col gap-2.5" data-testid="dispatch-out-now">
            {out.map((tr) => (
              <li key={tr.id}>
                <Link
                  href={`/dashboard/dispatch/${tr.id}`}
                  className="flex items-center gap-3 rounded-2xl border border-amber-300/70 bg-amber-50/70 p-4 transition hover:border-amber-400"
                >
                  <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-900">
                    <Icon name="truck" className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold tabular-nums">{formatVehicleNumber(tr.vehicleNumber)}</span>
                    <span className="block text-sm text-muted">
                      {fill(d.number, { number: tr.number })} · {fill(d.leftAt, { time: formatDateTime(locale, tr.outAt) })}
                    </span>
                  </span>
                  <span className="shrink-0 text-right text-sm">
                    <span className="block font-medium tabular-nums">{fill(d.qtyOut, { n: count.format(tr.out) })}</span>
                    <span className="block text-muted">{tr.products === 1 ? d.productsOne : fill(d.products, { n: tr.products })}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="text-xl">{d.recent}</h2>
        {trips.length === 0 ? (
          <EmptyState title={d.recentNone} icon={<Icon name="swap" className="h-7 w-7" />} />
        ) : (
          <ul className="divide-y divide-foreground/10 overflow-hidden rounded-2xl border border-accent-strong/60 bg-surface/80 shadow-sm" data-testid="dispatch-list">
            {trips.map((tr) => (
              <li key={tr.id}>
                <Link href={`/dashboard/dispatch/${tr.id}`} className="flex items-center gap-3 px-4 py-3 transition hover:bg-accent/40">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="font-semibold">{fill(d.number, { number: tr.number })}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${tr.status === "out" ? "bg-amber-100 text-amber-900" : "bg-accent text-foreground"}`}
                      >
                        {d.status[tr.status]}
                      </span>
                    </span>
                    <span className="block text-sm text-muted">
                      <span className="tabular-nums">{formatVehicleNumber(tr.vehicleNumber)}</span> ·{" "}
                      {fill(d.leftAt, { time: formatDateTime(locale, tr.outAt) })}
                    </span>
                  </span>
                  <span className="shrink-0 text-right text-sm tabular-nums">
                    <span className="block">{fill(d.qtyOut, { n: count.format(tr.out) })}</span>
                    {tr.returned !== null && <span className="block text-muted">{fill(d.qtyBack, { n: count.format(tr.returned) })}</span>}
                  </span>
                  <Icon name="arrowRight" className="h-4 w-4 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function BigTile({
  href,
  icon,
  title,
  hint,
  badge,
  primary,
  testId,
}: {
  href: string;
  icon: IconName;
  title: string;
  hint: string;
  badge?: string;
  primary?: boolean;
  testId: string;
}) {
  return (
    <Link
      href={href}
      data-testid={testId}
      className={`relative flex items-center gap-3 rounded-2xl border-2 px-4 py-3.5 transition active:scale-[0.99] ${
        primary
          ? "border-foreground bg-foreground text-background shadow-[0_10px_24px_-14px_rgba(31,58,43,0.8)]"
          : "border-accent-strong/60 bg-surface/80 hover:border-foreground/40"
      }`}
    >
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${primary ? "bg-background/15" : "bg-accent/70 text-brand"}`}>
        <Icon name={icon} className="h-5 w-5" />
      </span>
      <span className="min-w-0">
        <span className="block text-lg font-semibold leading-tight">{title}</span>
        <span className={`block text-sm leading-snug ${primary ? "text-background/80" : "text-muted"}`}>{hint}</span>
      </span>
      {badge && (
        <span className="absolute right-3 top-3 flex h-7 min-w-7 items-center justify-center rounded-full bg-amber-400 px-2 text-sm font-semibold text-amber-950">
          {badge}
        </span>
      )}
    </Link>
  );
}

export default function DispatchPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <DispatchContent />
    </Suspense>
  );
}
