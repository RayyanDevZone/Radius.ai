import { Suspense } from "react";
import Link from "next/link";
import { getContext } from "@/lib/auth-context";
import { listShopBalances } from "@/lib/ledger-data";
import { moneyFormatter } from "@/lib/money";
import { listShops } from "@/lib/shops-data";
import { getStoreSelection } from "@/lib/selected-store";
import { fill } from "@/lib/format";
import { getI18n } from "@/i18n/server";
import { EmptyState, Icon, SectionHeader } from "../_components/section";
import { SectionSkeleton } from "../_components/section-skeleton";
import { ImportDialog } from "../_components/import-button";
import { SearchableTable } from "../_components/searchable-list";
import { AddShopDialog } from "./add-shop-dialog";
import { ShopRowActions } from "./shop-row-actions";

async function ShopsContent() {
  // Tenant and role come from the session (getContext()).
  // listShops() is store-scoped: only the selected store's shops (an employee's own store).
  const [ctx, { selected }, shops, { locale, t }] = await Promise.all([getContext(), getStoreSelection(), listShops(), getI18n()]);
  const d = t.dashboard;
  const isOwner = ctx.role === "owner";
  // Owners see what each shop owes and can open its account (ledger).
  const balances = isOwner ? new Map((await listShopBalances()).map((b) => [b.shopId, b.balance])) : null;
  const money = moneyFormatter(locale);

  return (
    <section aria-labelledby="shops-title" className="flex flex-col gap-5">
      <SectionHeader
        id="shops-title"
        title={d.shops.title}
        count={shops.length}
        countLabel={d.shops}
        addLabel={d.shops.add}
        comingSoon={d.comingSoon}
        importAction={<ImportDialog kind="shops" label={d.importFile} t={d.importer} errors={d.shops.form.errors} />}
        canAdd={isOwner && selected !== null}
        addAction={<AddShopDialog t={d.shops} />}
      />
      {selected && <p className="-mt-3 text-sm text-muted" data-testid="store-scope">{fill(d.inStore, { store: selected.name })}</p>}

      {!selected ? (
        <EmptyState title={d.noStore.title} hint={d.noStore.hint} icon={<Icon name="store" className="h-7 w-7" />} />
      ) : shops.length === 0 ? (
        <EmptyState title={d.shops.empty} hint={d.shops.emptyHint} icon={<Icon name="shop" className="h-7 w-7" />} />
      ) : (
        <SearchableTable
          testId="shop-list"
          stack="md"
          labels={{ ...d.search, placeholder: d.shops.search }}
          columns={[
            { label: d.shops.columns.firm },
            { label: d.shops.columns.address, card: "full", className: "min-w-[13rem] text-muted" },
            { label: d.shops.columns.owner, card: "meta" as const },
            { label: d.shops.columns.mobile, card: "meta" as const, className: "whitespace-nowrap" },
            ...(isOwner ? [{ label: d.shops.columns.balance, card: "aside" as const, className: "whitespace-nowrap text-right" }] : []),
            ...(isOwner ? [{ label: d.rowActions.actions, srOnly: true, className: "w-14 py-1.5 pr-2 text-right" }] : []),
          ]}
          rows={shops.map((s) => ({
            id: s.id,
            search: [s.firmName, s.firmAddress, s.ownerName, s.mobile].join(" "),
            cells: [
              isOwner ? (
                <Link
                  key="f"
                  href={`/dashboard/shops/${s.id}`}
                  title={d.ledger.view}
                  data-testid="shop-ledger-link"
                  className="group flex items-center gap-3 font-medium"
                >
                  <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent/70 text-brand rt-cards:hidden">
                    <Icon name="shop" className="h-4 w-4" />
                  </span>
                  <span className="flex flex-col">
                    <span className="underline-offset-2 group-hover:underline">{s.firmName}</span>
                    <span className="text-xs font-normal text-brand">{d.ledger.view} →</span>
                  </span>
                </Link>
              ) : (
                <span key="f" className="flex items-center gap-3 font-medium">
                  <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent/70 text-brand rt-cards:hidden">
                    <Icon name="shop" className="h-4 w-4" />
                  </span>
                  {s.firmName}
                </span>
              ),
              s.firmAddress,
              s.ownerName,
              <a key="m" href={`tel:${s.mobile}`} className="font-medium underline-offset-2 hover:underline">
                {s.mobile}
              </a>,
              ...(balances
                ? [
                    <span
                      key="b"
                      className={`font-medium tabular-nums ${Number(balances.get(s.id) ?? 0) > 0 ? "text-amber-800" : "text-muted"}`}
                    >
                      {money(balances.get(s.id) ?? "0")}
                    </span>,
                  ]
                : []),
              ...(isOwner ? [<ShopRowActions key="a" t={d.shops} labels={d.rowActions} shop={s} />] : []),
            ],
          }))}
        />
      )}
    </section>
  );
}

export default function ShopsPage() {
  return (
    <Suspense fallback={<SectionSkeleton />}>
      <ShopsContent />
    </Suspense>
  );
}
