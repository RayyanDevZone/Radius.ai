import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getPageContext } from "@/lib/auth-context";
import { listOpenDispatches } from "@/lib/dispatch-data";
import { getStoreSelection } from "@/lib/selected-store";
import { getI18n } from "@/i18n/server";
import { EmptyState, Icon } from "../../_components/section";
import { InwardWizard } from "./inward-wizard";
import { PageLoader } from "@/components/loader";

/** Inward bill: owner only. ?trip=<id> opens that trip's returns directly (from its outward bill). */
async function InwardContent({ searchParams }: { searchParams: Promise<{ trip?: string | string[] }> }) {
  const ctx = await getPageContext();
  if (ctx.role !== "owner") redirect("/dashboard");
  const [{ selected }, trips, { locale, t }, sp] = await Promise.all([getStoreSelection(), listOpenDispatches(), getI18n(), searchParams]);
  const d = t.dashboard;

  if (!selected) {
    return (
      <section className="mx-auto flex max-w-2xl flex-col gap-5">
        <h1 className="text-3xl">{d.dispatch.inwardFlow.title}</h1>
        <EmptyState title={d.dispatch.errors.no_store} icon={<Icon name="store" className="h-7 w-7" />} />
      </section>
    );
  }
  const trip = typeof sp.trip === "string" ? sp.trip : null;
  return <InwardWizard d={d} locale={locale} storeName={selected.name} trips={trips} initialId={trip} />;
}

export default function InwardPage({ searchParams }: { searchParams: Promise<{ trip?: string | string[] }> }) {
  return (
    <Suspense fallback={<PageLoader />}>
      <InwardContent searchParams={searchParams} />
    </Suspense>
  );
}
