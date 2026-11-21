import { Suspense } from "react";
import { getBillFormData } from "@/lib/bill-form-data";
import { getStoreSelection } from "@/lib/selected-store";
import { getI18n } from "@/i18n/server";
import { EmptyState, Icon } from "../_components/section";
import { BillWizard } from "./bill-wizard";
import { PageLoader } from "@/components/loader";

/** "Generate bill": any member of the business. The store is the one picked in the side menu. */
async function BillContent() {
  const [{ selected }, data, { locale, t }] = await Promise.all([getStoreSelection(), getBillFormData(), getI18n()]);
  const d = t.dashboard;

  if (!selected) {
    return (
      <section className="mx-auto flex max-w-2xl flex-col gap-5">
        <h1 className="text-3xl">{d.bill.title}</h1>
        <EmptyState title={d.bill.errors.no_store} icon={<Icon name="store" className="h-7 w-7" />} />
      </section>
    );
  }

  return <BillWizard d={d} locale={locale} storeName={selected.name} shops={data.shops} products={data.products} paymentQr={data.paymentQr} />;
}

function BillSkeleton() {
  return <PageLoader />;
}

export default function BillPage() {
  return (
    <Suspense fallback={<BillSkeleton />}>
      <BillContent />
    </Suspense>
  );
}
