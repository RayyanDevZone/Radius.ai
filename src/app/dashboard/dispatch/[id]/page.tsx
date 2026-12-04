import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { getPageContext } from "@/lib/auth-context";
import { getDispatchBill } from "@/lib/dispatch-data";
import { isUuid } from "@/lib/row-action-result";
import { getI18n } from "@/i18n/server";
import { DispatchBillView } from "./dispatch-bill";
import { PageLoader } from "@/components/loader";

/** One trip's outward / inward bill. Owner only; current store only. */
async function DispatchBillContent({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string | string[] }> }) {
  const ctx = await getPageContext();
  if (ctx.role !== "owner") redirect("/dashboard");
  const [{ id }, sp, { locale, t }] = await Promise.all([params, searchParams, getI18n()]);
  if (!isUuid(id)) notFound();
  const bill = await getDispatchBill(id);
  if (!bill) notFound();
  return <DispatchBillView d={t.dashboard} locale={locale} bill={bill} saved={sp.saved === "1"} />;
}

export default function DispatchBillPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string | string[] }> }) {
  return (
    <Suspense fallback={<PageLoader />}>
      <DispatchBillContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
