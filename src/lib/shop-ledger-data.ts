import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { authUser } from "@/db/auth-schema";
import { deliveries, deliveryItems, payments, shops } from "@/db/schema";
import { requireOwner } from "@/lib/auth-context";
import { getStoreScope } from "@/lib/selected-store";
import { BUSINESS_TIME_ZONE } from "@/lib/deliveries";
import { fromPaise, toPaise } from "@/lib/money";
import type { PaymentMethod } from "@/lib/payments";
import { isUuid } from "@/lib/row-action-result";

/**
 * One line of a shop's account, oldest first:
 *   opening  the old balance the shop owed when it was added (always first)
 *   bill     a delivered delivery (goods given), with what was paid on it
 *   payment  money received on its own (not on a bill)
 * `balance` is what the shop owes after this line.
 */
export type LedgerEntry =
  | {
      kind: "bill";
      id: string;
      date: string;
      number: number;
      total: string;
      paid: string;
      methods: PaymentMethod[];
      items: { name: string; quantity: number; unitPrice: string; lineTotal: string }[];
      byName: string | null;
      balance: string;
    }
  | { kind: "payment"; id: string; date: string; amount: string; method: PaymentMethod; note: string | null; byName: string | null; balance: string }
  | { kind: "opening"; id: string; date: string; amount: string; balance: string };

export type ShopLedger = {
  shop: { id: string; firmName: string; firmAddress: string; ownerName: string; mobile: string };
  /** Old balance owed when the shop was added ("0.00" = none). */
  opening: string;
  billed: string;
  paid: string;
  balance: string;
  bills: number;
  entries: LedgerEntry[];
};

/**
 * Full account of one shop of the current store. Owners only. Null when the
 * shop isn't found (or belongs to another store or business).
 */
export async function getShopLedger(shopId: string): Promise<ShopLedger | null> {
  const { orgId } = await requireOwner();
  const scope = await getStoreScope();
  if (!scope || !isUuid(shopId)) return null;
  const { storeId } = scope;

  const [row] = await db
    .select({
      id: shops.id,
      firmName: shops.firmName,
      firmAddress: shops.firmAddress,
      ownerName: shops.ownerName,
      mobile: shops.mobile,
      openingBalance: shops.openingBalance,
      addedOn: sql<string>`(${shops.createdAt} at time zone ${BUSINESS_TIME_ZONE})::date::text`,
    })
    .from(shops)
    .where(and(eq(shops.id, shopId), eq(shops.organizationId, orgId), eq(shops.storeId, storeId)))
    .limit(1);
  if (!row) return null;
  const { openingBalance, addedOn, ...shop } = row;
  const opening = toPaise(openingBalance);

  const [billRows, paymentRows] = await Promise.all([
    db
      .select({
        id: deliveries.id,
        number: deliveries.number,
        total: deliveries.total,
        deliveredAt: deliveries.deliveredAt,
        date: sql<string>`(${deliveries.deliveredAt} at time zone ${BUSINESS_TIME_ZONE})::date::text`,
        byName: authUser.name,
      })
      .from(deliveries)
      .leftJoin(authUser, eq(authUser.id, deliveries.assignedTo))
      .where(
        and(
          eq(deliveries.organizationId, orgId),
          eq(deliveries.storeId, storeId),
          eq(deliveries.shopId, shopId),
          eq(deliveries.status, "delivered"),
        ),
      )
      .orderBy(asc(deliveries.deliveredAt)),
    db
      .select({
        id: payments.id,
        deliveryId: payments.deliveryId,
        amount: payments.amount,
        method: payments.method,
        date: payments.receivedOn,
        createdAt: payments.createdAt,
        note: payments.note,
        byName: authUser.name,
      })
      .from(payments)
      .leftJoin(authUser, eq(authUser.id, payments.receivedBy))
      .where(and(eq(payments.organizationId, orgId), eq(payments.storeId, storeId), eq(payments.shopId, shopId)))
      .orderBy(asc(payments.receivedOn), asc(payments.createdAt)),
  ]);

  const itemRows = billRows.length
    ? await db
        .select({
          deliveryId: deliveryItems.deliveryId,
          name: deliveryItems.productName,
          quantity: deliveryItems.quantity,
          unitPrice: deliveryItems.unitPrice,
          lineTotal: deliveryItems.lineTotal,
        })
        .from(deliveryItems)
        .where(and(eq(deliveryItems.organizationId, orgId), inArray(deliveryItems.deliveryId, billRows.map((b) => b.id))))
        .orderBy(asc(deliveryItems.productName))
    : [];

  const itemsByBill = new Map<string, { name: string; quantity: number; unitPrice: string; lineTotal: string }[]>();
  for (const { deliveryId, ...it } of itemRows) {
    const list = itemsByBill.get(deliveryId) ?? [];
    list.push(it);
    itemsByBill.set(deliveryId, list);
  }

  // Payments made on a bill are shown on that bill's line; the rest stand alone.
  const billIds = new Set(billRows.map((b) => b.id));
  const onBill = new Map<string, { paid: bigint; methods: Set<PaymentMethod> }>();
  const standalone: typeof paymentRows = [];
  for (const p of paymentRows) {
    if (p.deliveryId && billIds.has(p.deliveryId)) {
      const acc = onBill.get(p.deliveryId) ?? { paid: BigInt(0), methods: new Set<PaymentMethod>() };
      acc.paid += toPaise(p.amount);
      acc.methods.add(p.method as PaymentMethod);
      onBill.set(p.deliveryId, acc);
    } else {
      standalone.push(p);
    }
  }

  // Omit on each member of the union (plain Omit would merge them).
  type EntryWithoutBalance = LedgerEntry extends infer E ? (E extends LedgerEntry ? Omit<E, "balance"> : never) : never;
  type Row = { at: number; entry: EntryWithoutBalance; change: bigint };
  const rows: Row[] = [
    // The old balance comes before everything else.
    ...(opening > BigInt(0)
      ? [{ at: -Infinity, change: opening, entry: { kind: "opening", id: "opening", date: addedOn, amount: openingBalance } } satisfies Row]
      : []),
    ...billRows.map((b): Row => {
      const acc = onBill.get(b.id);
      const paid = acc?.paid ?? BigInt(0);
      return {
        at: b.deliveredAt?.getTime() ?? 0,
        change: toPaise(b.total) - paid,
        entry: {
          kind: "bill",
          id: b.id,
          date: b.date,
          number: b.number,
          total: b.total,
          paid: fromPaise(paid),
          methods: acc ? [...acc.methods] : [],
          items: itemsByBill.get(b.id) ?? [],
          byName: b.byName,
        },
      };
    }),
    ...standalone.map(
      (p): Row => ({
        at: p.createdAt.getTime(),
        change: -toPaise(p.amount),
        entry: { kind: "payment", id: p.id, date: p.date, amount: p.amount, method: p.method as PaymentMethod, note: p.note, byName: p.byName },
      }),
    ),
  ].sort((a, b) => a.at - b.at);

  let balance = BigInt(0);
  const entries = rows.map((r) => {
    balance += r.change;
    return { ...r.entry, balance: fromPaise(balance) } as LedgerEntry;
  });

  const billed = billRows.reduce((acc, b) => acc + toPaise(b.total), BigInt(0));
  const paid = paymentRows.reduce((acc, p) => acc + toPaise(p.amount), BigInt(0));
  return {
    shop,
    opening: fromPaise(opening),
    billed: fromPaise(billed),
    paid: fromPaise(paid),
    balance: fromPaise(opening + billed - paid),
    bills: billRows.length,
    entries,
  };
}
