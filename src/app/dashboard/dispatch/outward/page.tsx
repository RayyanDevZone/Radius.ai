import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getPageContext } from "@/lib/auth-context";
import { getOutwardFormData } from "@/lib/dispatch-data";
import { getStoreSelection } from "@/lib/selected-store";
import { getI18n } from "@/i18n/server";
import { EmptyState, Icon } from "../../_components/section";
import { OutwardWizard } from "./outward-wizard";
import { PageLoader } from "@/components/loader";

/** Outward bill: owner only. The store is the one picked in the side menu. */
async function OutwardContent() {
  const ctx = await getPageContext();
  if (ctx.role !== "owner") redirect("/dashboard");
  const [{ selected }, data, { t }] = await Promise.all([getStoreSelection(), getOutwardFormData(), getI18n()]);
  const d = t.dashboard;

  if (!selected) {
    return (
      <section className="mx-auto flex max-w-2xl flex-col gap-5">
        <h1 className="text-3xl">{d.dispatch.outwardFlow.title}</h1>
        <EmptyState title={d.dispatch.errors.no_store} icon={<Icon name="store" className="h-7 w-7" />} />
      </section>
    );
  }
  return <OutwardWizard d={d} storeName={selected.name} vehicles={data.vehicles} products={data.products} />;
}

export default function OutwardPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <OutwardContent />
    </Suspense>
  );
}
