import "server-only";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { authOrganization, authUser } from "@/db/auth-schema";
import { deliveries, deliveryItems, organizationProfile, payments, products, shops, stores, vehicles } from "@/db/schema";
import type { DeliveryStatus } from "@/lib/deliveries";
import { fromPaise, toPaise } from "@/lib/money";
import type { PaymentMethod } from "@/lib/payments";
import type { SaleUnit, SizeUnit } from "@/lib/products";
import type { StoreScope } from "@/lib/selected-store";

/**
 * Everything printed on a bill receipt (the "Bill saved" screen and the
 * image / message the user shares with the shop). Money is numeric(10,2) as
 * strings, like everywhere else.
 */
export type BillReceipt = {
  number: number;
  /** Only "delivered" is a final bill; the others are shown as not delivered / cancelled. */
  status: DeliveryStatus;
  /** When it was billed (delivered_at), or created if not delivered yet. ISO string. */
  billedAt: string;
  /** The planned day (yyyy-mm-dd). */
  scheduledFor: string;
  /** The person who delivered / is delivering it. */
  billedBy: string | null;
  vehicleNumber: string | null;
  notes: string | null;
  business: { name: string; phone: string | null; whatsapp: string | null };
  store: { name: string; address: string | null; firmNumber: string | null };
  shop: { firmName: string; ownerName: string; address: string; mobile: string };
  items: {
    name: string;
    /** Pack size from the product today, e.g. 25 kg (null if the product was deleted). */
    sizeValue: string | null;
    sizeUnit: SizeUnit | null;
    unit: SaleUnit | null;
    hsnCode: string | null;
    quantity: number;
    unitPrice: string;
    /** Taken off this line ("0.00" = none); lineTotal is after it. */
    discount: string;
    lineTotal: string;
  }[];
  /** Number of pieces / bags / … over all lines. */
  totalQuantity: number;
  total: string;
  /** Paid on this bill, and how (empty when nothing was paid). */
  paid: string;
  methods: PaymentMethod[];
  /** Left unpaid on this bill. */
  due: string;
  /**
   * Old balance the shop paid together with this bill (not part of this
   * bill's own payment), and how. "0.00" when none.
   */
  oldPaid: string;
  oldPaidMethods: PaymentMethod[];
  /**
   * What the shop owed before this bill, and owes now (negative = advance).
   * Null when the bill isn't delivered: it isn't on the shop's account yet.
   */
  previousBalance: string | null;
  balance: string | null;
  /** The business's payment QR (data: URL), only when the shop still owes money. */
  paymentQr: string | null;
};

/**
 * The receipt of one bill (delivery) of the current store, or null. The
 * caller passes the store scope it got from the session (getStoreScope() /
 * storeScopeOrError()), never ids from the client: every row is filtered by
 * organization and store. Employees only get the bills assigned to them, the
 * same ones the Deliveries list shows them.
 */
export async function getBillReceipt(scope: StoreScope, deliveryId: string): Promise<BillReceipt | null> {
  const { orgId, storeId, role, userId } = scope;

  const [bill] = await db
    .select({
      number: deliveries.number,
      status: deliveries.status,
      deliveredAt: deliveries.deliveredAt,
      createdAt: deliveries.createdAt,
      createdAtRaw: sql<string>`${deliveries.createdAt}::text`,
      scheduledFor: deliveries.scheduledFor,
      notes: deliveries.notes,
      vehicleNumber: vehicles.number,
      total: deliveries.total,
      shopId: deliveries.shopId,
      billedBy: authUser.name,
      firmName: shops.firmName,
      ownerName: shops.ownerName,
      address: shops.firmAddress,
      mobile: shops.mobile,
      storeName: stores.name,
      storeAddress: stores.address,
      storeFirmNumber: stores.firmNumber,
    })
    .from(deliveries)
    .innerJoin(shops, and(eq(shops.id, deliveries.shopId), eq(shops.organizationId, orgId)))
    .innerJoin(stores, and(eq(stores.id, deliveries.storeId), eq(stores.organizationId, orgId)))
    .leftJoin(authUser, eq(authUser.id, deliveries.assignedTo))
    .leftJoin(vehicles, and(eq(vehicles.id, deliveries.vehicleId), eq(vehicles.organizationId, orgId)))
    .where(
      and(
        eq(deliveries.id, deliveryId),
        eq(deliveries.organizationId, orgId),
        eq(deliveries.storeId, storeId),
        role === "owner" ? undefined : eq(deliveries.assignedTo, userId),
      ),
    )
    .limit(1);
  if (!bill) return null;

  const [items, paidRows, oldRows, [business], [ledger]] = await Promise.all([
    db
      .select({
        name: deliveryItems.productName,
        sizeValue: products.sizeValue,
        sizeUnit: products.sizeUnit,
        unit: products.unit,
        hsnCode: products.hsnCode,
        quantity: deliveryItems.quantity,
        unitPrice: deliveryItems.unitPrice,
        discount: deliveryItems.discount,
        lineTotal: deliveryItems.lineTotal,
      })
      .from(deliveryItems)
      .leftJoin(products, and(eq(products.id, deliveryItems.productId), eq(products.organizationId, orgId)))
      .where(and(eq(deliveryItems.deliveryId, deliveryId), eq(deliveryItems.organizationId, orgId)))
      .orderBy(asc(deliveryItems.productName)),
    db
      .select({ amount: payments.amount, method: payments.method })
      .from(payments)
      .where(and(eq(payments.deliveryId, deliveryId), eq(payments.organizationId, orgId), eq(payments.storeId, storeId))),
    // Old balance paid with the bill: saved in the same transaction as the
    // bill without a delivery_id, so its created_at (now() = transaction
    // start) is exactly the bill's.
    db
      .select({ amount: payments.amount, method: payments.method })
      .from(payments)
      .where(
        and(
          eq(payments.organizationId, orgId),
          eq(payments.storeId, storeId),
          eq(payments.shopId, bill.shopId),
          isNull(payments.deliveryId),
          sql`${payments.createdAt} = ${bill.createdAtRaw}::timestamptz`,
        ),
      ),
    db
      .select({
        name: authOrganization.name,
        phone: organizationProfile.businessPhone,
        whatsapp: organizationProfile.whatsappNumber,
        paymentQr: organizationProfile.paymentQr,
      })
      .from(authOrganization)
      .leftJoin(organizationProfile, eq(organizationProfile.organizationId, authOrganization.id))
      .where(eq(authOrganization.id, orgId))
      .limit(1),
    // The shop's balance now: delivered bills − payments, in this store.
    db.execute<{ balance: string }>(sql`
      select (
        coalesce((select opening_balance from ${shops}
                   where id = ${bill.shopId} and organization_id = ${orgId}), 0)
        + coalesce((select sum(total) from ${deliveries}
                   where organization_id = ${orgId} and store_id = ${storeId} and shop_id = ${bill.shopId} and status = 'delivered'), 0)
        - coalesce((select sum(amount) from ${payments}
                     where organization_id = ${orgId} and store_id = ${storeId} and shop_id = ${bill.shopId}), 0)
      )::text as balance
    `).then((r) => r.rows),
  ]);

  const paidPaise = paidRows.reduce((acc, p) => acc + toPaise(p.amount), BigInt(0));
  const totalPaise = toPaise(bill.total);
  const balancePaise = toPaise(ledger?.balance ?? "0");
  const oldPaidPaise = oldRows.reduce((acc, p) => acc + toPaise(p.amount), BigInt(0));
  // Before this bill: take the bill back out, and give back what was paid on
  // it and towards the old balance with it.
  const previousPaise = balancePaise - totalPaise + paidPaise + oldPaidPaise;
  const delivered = bill.status === "delivered";

  return {
    number: bill.number,
    // The check constraint guarantees the status.
    status: bill.status as DeliveryStatus,
    billedAt: (bill.deliveredAt ?? bill.createdAt).toISOString(),
    scheduledFor: bill.scheduledFor,
    billedBy: bill.billedBy,
    vehicleNumber: bill.vehicleNumber,
    notes: bill.notes,
    business: { name: business?.name ?? "", phone: business?.phone ?? null, whatsapp: business?.whatsapp ?? null },
    store: { name: bill.storeName, address: bill.storeAddress, firmNumber: bill.storeFirmNumber },
    shop: { firmName: bill.firmName, ownerName: bill.ownerName, address: bill.address, mobile: bill.mobile },
    // The check constraints guarantee the unit values.
    items: items.map((i) => ({ ...i, sizeUnit: i.sizeUnit as SizeUnit | null, unit: i.unit as SaleUnit | null })),
    totalQuantity: items.reduce((acc, i) => acc + i.quantity, 0),
    total: bill.total,
    paid: fromPaise(paidPaise),
    methods: [...new Set(paidRows.map((p) => p.method as PaymentMethod))],
    due: fromPaise(totalPaise - paidPaise),
    oldPaid: fromPaise(oldPaidPaise),
    oldPaidMethods: [...new Set(oldRows.map((p) => p.method as PaymentMethod))],
    previousBalance: delivered ? fromPaise(previousPaise) : null,
    balance: delivered ? fromPaise(balancePaise) : null,
    paymentQr: delivered && balancePaise > BigInt(0) ? (business?.paymentQr ?? null) : null,
  };
}
