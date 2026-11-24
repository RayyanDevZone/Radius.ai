import { Suspense } from "react";
import { getContext } from "@/lib/auth-context";
import { listVehicles } from "@/lib/vehicles-data";
import { getStoreSelection } from "@/lib/selected-store";
import { fill } from "@/lib/format";
import { formatVehicleNumber } from "@/lib/vehicles";
import { getI18n } from "@/i18n/server";
import { EmptyState, Icon, SectionHeader } from "../_components/section";
import { SectionSkeleton } from "../_components/section-skeleton";
import { ImportDialog } from "../_components/import-button";
import { SearchableTable } from "../_components/searchable-list";
import { AddVehicleDialog } from "./add-vehicle-dialog";
import { VehicleRowActions } from "./vehicle-row-actions";
import { TYPE_ICONS } from "./vehicle-icons";

async function VehiclesContent() {
  // Tenant, role and store come from the session; listVehicles() is store-scoped.
  const [ctx, { selected }, vehicles, { t }] = await Promise.all([getContext(), getStoreSelection(), listVehicles(), getI18n()]);
  const d = t.dashboard;
  const v = d.vehicles;
  const isOwner = ctx.role === "owner";

  return (
    <section aria-labelledby="vehicles-title" className="flex flex-col gap-5">
      <SectionHeader
        id="vehicles-title"
        title={v.title}
        count={vehicles.length}
        countLabel={v}
        addLabel={v.add}
        comingSoon={d.comingSoon}
        importAction={<ImportDialog kind="vehicles" label={d.importFile} t={d.importer} errors={v.form.errors} />}
        canAdd={isOwner && selected !== null}
        addAction={<AddVehicleDialog t={v} />}
      />
      {selected && <p className="-mt-3 text-sm text-muted" data-testid="store-scope">{fill(d.inStore, { store: selected.name })}</p>}

      {!selected ? (
        <EmptyState title={d.noStore.title} hint={d.noStore.hint} icon={<Icon name="store" className="h-7 w-7" />} />
      ) : vehicles.length === 0 ? (
        <EmptyState title={v.empty} hint={v.emptyHint} icon={<Icon name="truck" className="h-7 w-7" />} />
      ) : (
        <SearchableTable
          testId="vehicle-list"
          stack="sm"
          labels={{ ...d.search, placeholder: v.search }}
          columns={[{ label: v.columns.number }, { label: v.columns.type, card: "meta" }, ...(isOwner ? [{ label: d.rowActions.actions, srOnly: true, className: "w-14 py-1.5 pr-2 text-right" }] : [])]}
          rows={vehicles.map((row) => ({
            id: row.id,
            search: [row.number, v.types[row.type]].join(" "),
            cells: [
              <span key="n" className="inline-flex items-center rounded-lg border-2 border-foreground/80 bg-background px-2.5 py-0.5 font-semibold tracking-[0.12em] whitespace-nowrap">
                {formatVehicleNumber(row.number)}
              </span>,
              <span key="t" className="flex items-center gap-3 text-muted">
                <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent/70 text-brand rt-cards:hidden [&>svg]:h-5 [&>svg]:w-5">
                  {TYPE_ICONS[row.type]}
                </span>
                {v.types[row.type]}
              </span>,
              ...(isOwner ? [<VehicleRowActions key="a" t={v} labels={d.rowActions} vehicle={row} />] : []),
            ],
          }))}
        />
      )}
    </section>
  );
}

export default function VehiclesPage() {
  return (
    <Suspense fallback={<SectionSkeleton />}>
      <VehiclesContent />
    </Suspense>
  );
}
