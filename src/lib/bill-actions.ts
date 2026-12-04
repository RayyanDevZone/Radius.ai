"use server";

import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { deliveries, deliveryItems, payments, products, shops, stock } from "@/db/schema";
import { getBillReceipt, type BillReceipt } from "@/lib/bill-receipt-data";
import { billPaymentMethod, lineDiscountPaise, moneyMethod, normalizeBillInput, oldPaidPaise, paidNowPaise, validateBillShape, type BillField } from "@/lib/bills";
import { businessToday } from "@/lib/deliveries";
import { fill } from "@/lib/format";
import { getI18n } from "@/i18n/server";
import { fromPaise, sumMoney, toPaise } from "@/lib/money";
import { isUuid } from "@/lib/row-action-result";
import { storeScopeOrError } from "@/lib/selected-store";

export type CreateBillResult =
  /** `receipt` has every detail for the receipt screen and sharing (null only if it couldn't be read back). */
  | { ok: true; number: number; total: string; paid: string; due: string; oldPaid: string; receipt: BillReceipt | null }
  | { ok: false; error: "invalid_input"; field: BillField }
  | { ok: false; error: "no_store" | "forbidden" | "failed" };

/**
 * Saves a bill made at the shop: a delivery that is already delivered (by the
 * person saving it), its items at today's product prices less any discount
 * for a line (₹ off the line, ₹ off each unit, or a %), the stock taken out
 * of the store picked in the side menu, the money paid now (if any), and any
 * money paid towards the shop's old balance (its own payment, not on the bill).
 * Any member of the business (owner or employee) can do this; the shop and
 * products must belong to that store (an employee's is always their own).
 */
export async function createBill(raw: Record<string, unknown>): Promise<CreateBillResult> {
  // The store comes from the server-side selection (tenant-checked), never the client.
  const ctx = await storeScopeOrError(false);
  if (typeof ctx === "string") return { ok: false, error: ctx };

  const input = normalizeBillInput(raw ?? {});
  const invalid = validateBillShape(input);
  if (invalid) return { ok: false, error: "invalid_input", field: invalid };
  const productIds = input.items.map((i) => i.productId);
  if (!isUuid(input.shopId)) return { ok: false, error: "invalid_input", field: "shopId" };
  if (!productIds.every(isUuid)) return { ok: false, error: "invalid_input", field: "items" };

  try {
    const [[shop], productRows] = await Promise.all([
      db
        .select({ id: shops.id })
        .from(shops)
        .where(and(eq(shops.id, input.shopId), eq(shops.organizationId, ctx.orgId), eq(shops.storeId, ctx.storeId)))
        .limit(1),
      db
        .select({ id: products.id, name: products.name, price: products.price })
        .from(products)
        .where(and(inArray(products.id, productIds), eq(products.organizationId, ctx.orgId), eq(products.storeId, ctx.storeId))),
    ]);
    if (!shop) return { ok: false, error: "invalid_input", field: "shopId" };
    if (productRows.length !== productIds.length) return { ok: false, error: "invalid_input", field: "items" };

    const byId = new Map(productRows.map((p) => [p.id, p]));
    const items: (Omit<typeof deliveryItems.$inferInsert, "deliveryId" | "productId"> & { productId: string; quantity: number })[] = [];
    for (const i of input.items) {
      const p = byId.get(i.productId)!;
      // The discount can't be more than the line (price from the database).
      const offPaise = lineDiscountPaise(p.price, i.quantity, i.discountType, i.discount);
      if (offPaise === null) return { ok: false, error: "invalid_input", field: "discount" };
      items.push({
        organizationId: ctx.orgId,
        productId: p.id,
        productName: p.name,
        unitPrice: p.price,
        quantity: i.quantity,
        discount: fromPaise(offPaise),
        lineTotal: fromPaise(toPaise(p.price) * BigInt(i.quantity) - offPaise),
      });
    }
    const total = sumMoney(items.map((i) => i.lineTotal));
    // numeric(10,2) holds up to 99,999,999.99.
    if (total.split(".")[0].length > 8) return { ok: false, error: "invalid_input", field: "items" };

    const totalPaise = toPaise(total);
    const paid = paidNowPaise(input, totalPaise);
    if (paid === null) return { ok: false, error: "invalid_input", field: "paidAmount" };

    const wantsOldPaid = toPaise(input.oldPaid) > BigInt(0);
    // The note on that payment, in the language of the person saving it.
    const oldNote = wantsOldPaid ? (await getI18n()).t.dashboard.bill.payment.oldNote : "";

    const saved = await db.transaction(async (tx) => {
      // One number at a time per business, so two saves never get the same #.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`deliveries:${ctx.orgId}`}))`);

      // What the shop owes before this bill (delivered bills − payments, in this store).
      let oldPaid = BigInt(0);
      if (wantsOldPaid) {
        const { rows } = await tx.execute<{ balance: string }>(sql`
          select (
            coalesce((select sum(total) from ${deliveries}
                       where organization_id = ${ctx.orgId} and store_id = ${ctx.storeId} and shop_id = ${input.shopId} and status = 'delivered'), 0)
            - coalesce((select sum(amount) from ${payments}
                         where organization_id = ${ctx.orgId} and store_id = ${ctx.storeId} and shop_id = ${input.shopId}), 0)
          )::text as balance
        `);
        const checked = oldPaidPaise(input.oldPaid, toPaise(rows[0]?.balance ?? "0"));
        if (checked === null) return null;
        oldPaid = checked;
      }
      const [{ next }] = await tx
        .select({ next: sql<number>`coalesce(max(${deliveries.number}), 0) + 1` })
        .from(deliveries)
        .where(eq(deliveries.organizationId, ctx.orgId));

      const [row] = await tx
        .insert(deliveries)
        .values({
          organizationId: ctx.orgId,
          number: Number(next),
          storeId: ctx.storeId,
          shopId: input.shopId,
          assignedTo: ctx.userId,
          status: "delivered",
          deliveredAt: new Date(),
          scheduledFor: businessToday(),
          total,
          createdBy: ctx.userId,
        })
        .returning({ id: deliveries.id, number: deliveries.number });

      await tx.insert(deliveryItems).values(items.map((i) => ({ ...i, deliveryId: row.id })));

      // Take the goods out of the store's stock (it may go below 0 if stock wasn't kept up to date).
      await tx
        .insert(stock)
        .values(items.map((i) => ({ organizationId: ctx.orgId, storeId: ctx.storeId, productId: i.productId, quantity: -i.quantity })))
        .onConflictDoUpdate({
          target: [stock.storeId, stock.productId],
          set: { quantity: sql`${stock.quantity} + excluded.quantity`, updatedAt: new Date() },
        });

      if (paid > BigInt(0)) {
        await tx.insert(payments).values({
          organizationId: ctx.orgId,
          storeId: ctx.storeId,
          shopId: input.shopId,
          deliveryId: row.id,
          amount: fromPaise(paid),
          method: billPaymentMethod(input),
          receivedBy: ctx.userId,
        });
      }

      // Not linked to the bill: it pays off older bills, so the bill's own paid / due stay as they are.
      if (oldPaid > BigInt(0)) {
        await tx.insert(payments).values({
          organizationId: ctx.orgId,
          storeId: ctx.storeId,
          shopId: input.shopId,
          amount: fromPaise(oldPaid),
          method: moneyMethod(input.oldMethod),
          receivedBy: ctx.userId,
          note: fill(oldNote, { number: row.number }),
        });
      }
      return { ...row, oldPaid };
    });
    // More than the shop owed (it may have changed since the screen loaded); nothing was saved.
    if (!saved) return { ok: false, error: "invalid_input", field: "oldPaid" };

    // The bill is saved; a failed read-back only loses the receipt, not the bill.
    const receipt = await getBillReceipt(ctx, saved.id).catch((err) => {
      console.error("getBillReceipt failed", err);
      return null;
    });
    return { ok: true, number: saved.number, total, paid: fromPaise(paid), due: fromPaise(totalPaise - paid), oldPaid: fromPaise(saved.oldPaid), receipt };
  } catch (err) {
    console.error("createBill failed", err);
    return { ok: false, error: "failed" };
  }
}
