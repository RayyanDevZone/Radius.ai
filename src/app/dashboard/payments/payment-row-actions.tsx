"use client";

import { useRouter } from "next/navigation";
import { deletePayment } from "@/lib/payment-actions";
import type { Dictionary } from "@/i18n/dictionaries";
import { RowActions } from "../_components/row-actions";
import { Icon } from "../_components/section";

/**
 * ⋮ menu for one payment: View bill (when the payment is tied to a delivery)
 * and Delete (for payments entered by mistake).
 */
export function PaymentRowActions({
  manage,
  labels,
  viewBillLabel,
  id,
  name,
  deliveryId,
}: {
  manage: Dictionary["dashboard"]["payments"]["manage"];
  labels: Dictionary["dashboard"]["rowActions"];
  viewBillLabel: string;
  id: string;
  name: string;
  deliveryId: string | null;
}) {
  const router = useRouter();
  const billHref = deliveryId ? `/dashboard/deliveries/${deliveryId}?from=payments` : null;

  return (
    <RowActions
      labels={labels}
      manage={manage}
      name={name}
      extraItems={
        billHref
          ? [
              {
                key: "view-bill",
                label: viewBillLabel,
                icon: <Icon name="receipt" className="h-4 w-4 shrink-0" />,
                onSelect: () => router.push(billHref),
              },
            ]
          : []
      }
      onDelete={() => deletePayment(id)}
    />
  );
}
