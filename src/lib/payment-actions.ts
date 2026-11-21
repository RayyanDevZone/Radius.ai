"use server";

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { payments, shops } from "@/db/schema";
import { businessToday } from "@/lib/deliveries";
import { normalizePaymentInput, validatePaymentInput, type PaymentField } from "@/lib/payments";
import { isUuid, type DeleteResult } from "@/lib/row-action-result";
import { storeScopeOrError } from "@/lib/selected-store";

export type RecordPaymentResult =
  | { ok: true }
  | { ok: false; error: "invalid_input"; field: PaymentField }
  | { ok: false; error: "forbidden" | "failed" | "no_store" };

/** Records money received from a shop of the current store. Owners only. */
export async function recordPayment(raw: Record<string, unknown>): Promise<RecordPaymentResult> {
  const ctx = await storeScopeOrError(true);
  if (typeof ctx === "string") return { ok: false, error: ctx };

  const input = normalizePaymentInput(raw ?? {});
  const invalid = validatePaymentInput(input, businessToday());
  if (invalid) return { ok: false, error: "invalid_input", field: invalid };
  if (!isUuid(input.shopId)) return { ok: false, error: "invalid_input", field: "shopId" };

  try {
    const [shop] = await db
      .select({ id: shops.id })
      .from(shops)
      .where(and(eq(shops.id, input.shopId), eq(shops.organizationId, ctx.orgId), eq(shops.storeId, ctx.storeId)))
      .limit(1);
    if (!shop) return { ok: false, error: "invalid_input", field: "shopId" };

    await db.insert(payments).values({
      organizationId: ctx.orgId,
      storeId: ctx.storeId,
      shopId: input.shopId,
      amount: input.amount,
      method: input.method,
      receivedOn: input.receivedOn,
      note: input.note,
      receivedBy: ctx.userId,
    });
    return { ok: true };
  } catch (err) {
    console.error("recordPayment failed", err);
    return { ok: false, error: "failed" };
  }
}

/** Deletes a payment of the current store entered by mistake. Owners only. */
export async function deletePayment(id: string): Promise<DeleteResult> {
  const ctx = await storeScopeOrError(true);
  if (typeof ctx === "string") return { ok: false, error: ctx === "forbidden" ? "forbidden" : "not_found" };
  if (!isUuid(id)) return { ok: false, error: "not_found" };
  try {
    const rows = await db
      .delete(payments)
      .where(and(eq(payments.id, id), eq(payments.organizationId, ctx.orgId), eq(payments.storeId, ctx.storeId)))
      .returning({ id: payments.id });
    return rows.length ? { ok: true } : { ok: false, error: "not_found" };
  } catch (err) {
    console.error("deletePayment failed", err);
    return { ok: false, error: "failed" };
  }
}
