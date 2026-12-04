import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getPageContext } from "@/lib/auth-context";
import { getBillReceipt } from "@/lib/bill-receipt-data";
import { isUuid } from "@/lib/row-action-result";
import { getStoreScope } from "@/lib/selected-store";
import { getI18n } from "@/i18n/server";
import { BillReceiptScreen } from "../../bill/bill-receipt";
import { PageLoader } from "@/components/loader";

/**
 * "View bill" for one delivery: the full receipt (business, store, shop,
 * items, payments, balances, status, vehicle, notes) with Share / WhatsApp /
 * Download. Same access as the Deliveries list: the current store only, and
 * employees only see the bills assigned to them. Anything else is a 404.
 */
async function BillContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Redirects to /login or /onboarding when there's no tenant.
  const [{ id }, { from }, , { locale, t }] = await Promise.all([params, searchParams, getPageContext(), getI18n()]);
  const scope = await getStoreScope();
  if (!scope || !isUuid(id)) notFound();

  const receipt = await getBillReceipt(scope, id);
  if (!receipt) notFound();

  // Opened from a payment's ⋮ menu: go back to Payments instead of Deliveries.
  const fromPayments = from === "payments";
  return (
    <BillReceiptScreen
      d={t.dashboard}
      locale={locale}
      receipt={receipt}
      shopMobile={receipt.shop.mobile}
      backHref={fromPayments ? "/dashboard/payments" : "/dashboard/deliveries"}
      backLabel={fromPayments ? t.dashboard.payments.backToPayments : undefined}
    />
  );
}

function BillSkeleton() {
  return <PageLoader />;
}

export default function DeliveryBillPage({ params, searchParams }: PageProps<"/dashboard/deliveries/[id]">) {
  return (
    <Suspense fallback={<BillSkeleton />}>
      <BillContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
