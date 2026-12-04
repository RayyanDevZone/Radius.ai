import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPageContext } from "@/lib/auth-context";
import { businessToday } from "@/lib/deliveries";
import { fill, formatDay, plural } from "@/lib/format";
import { fromPaise, moneyFormatter, toPaise } from "@/lib/money";
import { getShopLedger, type LedgerEntry } from "@/lib/shop-ledger-data";
import { getI18n } from "@/i18n/server";
import type { Dictionary } from "@/i18n/dictionaries";
import { EmptyState, Icon } from "../../_components/section";
import { PageLoader } from "@/components/loader";

/**
 * A shop's account (ledger), for the owner: totals, then every bill and
 * payment, newest first, with what the shop owed after each one.
 */
async function LedgerContent({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, ctx, { locale, t }] = await Promise.all([params, getPageContext(), getI18n()]);
  // Shop accounts are business money: owners only.
  if (ctx.role !== "owner") notFound();
  const ledger = await getShopLedger(id);
  if (!ledger) notFound();

  const d = t.dashboard;
  const l = d.ledger;
  const money = moneyFormatter(locale);
  const today = businessToday();
  const balance = Number(ledger.balance);
  const entries = [...ledger.entries].reverse();

  return (
    <section aria-labelledby="ledger-title" className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Link href="/dashboard/shops" className="inline-flex items-center gap-1.5 self-start rounded-full py-1 text-sm text-muted transition hover:text-foreground">
          <Icon name="arrowLeft" className="h-4 w-4" />
          {l.back}
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 id="ledger-title" className="text-3xl sm:text-4xl">
              {ledger.shop.firmName}
            </h1>
            <p className="mt-1 text-sm text-muted">
              {ledger.shop.ownerName} · {ledger.shop.firmAddress}
            </p>
          </div>
          <a
            href={`tel:${ledger.shop.mobile}`}
            className="inline-flex h-11 items-center gap-2 rounded-full border border-accent-strong/70 bg-surface/70 px-4 text-sm font-medium transition hover:bg-accent/50"
          >
            <Icon name="phone" className="h-4 w-4" />
            <span className="tabular-nums">{ledger.shop.mobile}</span>
          </a>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="ledger-totals">
        <div className="col-span-2 flex flex-col gap-1 rounded-2xl border border-accent-strong/60 bg-surface/70 p-4 shadow-sm sm:col-span-1">
          <dt className="text-sm text-muted">{balance < 0 ? l.advance : l.balance}</dt>
          <dd className={`text-3xl font-semibold tabular-nums ${balance > 0 ? "text-amber-800" : "text-brand"}`} data-testid="ledger-balance">
            {balance === 0 ? l.settled : money(String(Math.abs(balance)))}
          </dd>
        </div>
        <div className="flex min-w-0 flex-col gap-1 rounded-2xl border border-accent-strong/60 bg-surface/70 p-4 shadow-sm">
          <dt className="text-sm text-muted">{l.billed}</dt>
          <dd className="break-words text-lg font-semibold tabular-nums sm:text-xl">{money(ledger.billed)}</dd>
          <dd className="text-xs text-muted">{plural(ledger.bills, l.billsOne, l.bills)}</dd>
        </div>
        <div className="flex min-w-0 flex-col gap-1 rounded-2xl border border-accent-strong/60 bg-surface/70 p-4 shadow-sm">
          <dt className="text-sm text-muted">{l.paid}</dt>
          <dd className="break-words text-lg font-semibold tabular-nums sm:text-xl">{money(ledger.paid)}</dd>
        </div>
      </dl>

      <div className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-2xl">{l.history}</h2>
          {entries.length > 1 && <span className="text-xs text-muted">{l.newestFirst}</span>}
        </div>
        {entries.length === 0 ? (
          <EmptyState title={l.empty} hint={l.emptyHint} icon={<Icon name="receipt" className="h-7 w-7" />} />
        ) : (
          <ol className="flex flex-col gap-2.5" data-testid="ledger-entries">
            {entries.map((e) => (
              <LedgerRow key={e.id} e={e} d={d} money={money} locale={locale} today={today} />
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}

function LedgerRow({
  e,
  d,
  money,
  locale,
  today,
}: {
  e: LedgerEntry;
  d: Dictionary["dashboard"];
  money: (v: string) => string;
  locale: string;
  today: string;
}) {
  const l = d.ledger;
  const methods = d.payments.methods;
  const after = Number(e.balance);
  // Right-hand column from 640px; on phones it wraps to a full-width footer
  // line, so the entry's own text keeps the card's width.
  const balanceCell = (
    <div className="flex basis-full items-baseline justify-between gap-3 border-t border-foreground/10 pt-2.5 sm:basis-auto sm:flex-col sm:items-end sm:justify-start sm:gap-0 sm:border-0 sm:pt-0">
      <span className="text-xs text-muted">{l.balanceAfter}</span>
      <span className={`font-semibold tabular-nums ${after > 0 ? "text-amber-800" : "text-brand"}`}>{money(e.balance)}</span>
    </div>
  );

  if (e.kind === "opening") {
    return (
      <li className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50/60 p-4" data-kind="opening">
        <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-900">
          <Icon name="clock" className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium">
            {l.opening} · <span className="tabular-nums">{money(e.amount)}</span>
          </p>
          <p className="text-xs text-muted">
            {formatDay(locale, e.date, today)} · {l.openingHint}
          </p>
        </div>
        {balanceCell}
      </li>
    );
  }

  if (e.kind === "payment") {
    return (
      <li className="flex flex-wrap items-center gap-3 rounded-2xl border border-accent-strong/40 bg-accent/25 p-4" data-kind="payment">
        <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-brand">
          <Icon name="wallet" className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium">
            {l.payment} · <span className="tabular-nums text-brand">{money(e.amount)}</span>
          </p>
          <p className="text-xs text-muted">
            {formatDay(locale, e.date, today)} · {methods[e.method]}
            {e.byName && ` · ${fill(l.by, { name: e.byName })}`}
            {e.note && ` · ${e.note}`}
          </p>
        </div>
        {balanceCell}
      </li>
    );
  }

  const due = toPaise(e.total) - toPaise(e.paid);
  return (
    <li className="rounded-2xl border border-accent-strong/60 bg-surface/70 p-4 shadow-sm" data-kind="bill">
      <div className="flex flex-wrap items-start gap-3">
        <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/70 text-brand">
          <Icon name="receipt" className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium">
            {fill(l.bill, { number: e.number })} · <span className="tabular-nums">{money(e.total)}</span>
          </p>
          <p className="text-xs text-muted">
            {formatDay(locale, e.date, today)}
            {e.byName && ` · ${fill(l.by, { name: e.byName })}`}
          </p>
          <p className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
            {Number(e.paid) > 0 && (
              <span className="rounded-full bg-accent px-2 py-0.5 font-medium">
                {l.paidAmount} {money(e.paid)}
                {e.methods.length > 0 && ` · ${e.methods.map((m) => methods[m]).join(", ")}`}
              </span>
            )}
            {due > BigInt(0) ? (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-900">{fill(l.onCredit, { amount: money(fromPaise(due)) })}</span>
            ) : (
              <span className="rounded-full bg-accent/60 px-2 py-0.5 font-medium">{l.paidFull}</span>
            )}
          </p>
        </div>
        {balanceCell}
      </div>
      {e.items.length > 0 && (
        <details className="group mt-3 border-t border-foreground/10 pt-2">
          <summary className="flex cursor-pointer list-none items-center gap-1 text-sm font-medium text-brand">
            {l.showItems} ({e.items.length})
            <span aria-hidden className="transition-transform group-open:rotate-90">
              ›
            </span>
          </summary>
          <ul className="mt-2 flex flex-col gap-1 text-sm">
            {e.items.map((it, i) => (
              <li key={i} className="flex justify-between gap-3">
                <span className="min-w-0">
                  {it.name} <span className="text-muted">· {it.quantity} × {money(it.unitPrice)}</span>
                </span>
                <span className="shrink-0 tabular-nums">{money(it.lineTotal)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

function LedgerSkeleton() {
  return <PageLoader />;
}

export default function ShopLedgerPage({ params }: PageProps<"/dashboard/shops/[id]">) {
  return (
    <Suspense fallback={<LedgerSkeleton />}>
      <LedgerContent params={params} />
    </Suspense>
  );
}
