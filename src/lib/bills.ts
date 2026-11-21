// Bill rules (the employee "Generate bill" flow). Shared by the bill screen
// (client) and the server action. The server always re-validates and always
// uses the product prices from the database, never prices from the client.
//
// A bill is saved as a delivery that is already "delivered" (the employee is
// at the shop), plus a payment row for whatever was paid on the spot. The
// shop ledger and the dashboard read those tables, so nothing else is needed.
import { cleanMoney, isMoney, toPaise } from "@/lib/money";
import { MAX_DELIVERY_ITEMS, MAX_QUANTITY } from "@/lib/deliveries";

/** How the shop paid. "online" is stored as the "upi" payment method. */
export const BILL_PAY_TYPES = ["cash", "online", "credit"] as const;
export type BillPayType = (typeof BILL_PAY_TYPES)[number];

/** full = the whole bill; part = some of it (rest is owed). Credit is always "part" (may be 0). */
export type BillPaidHow = "full" | "part";

/** The method used for money paid now. Credit + something paid now picks cash or online. */
export type BillMoneyMethod = "cash" | "online";

export type BillInput = {
  shopId: string;
  items: { productId: string; quantity: number }[];
  payType: BillPayType;
  paidHow: BillPaidHow;
  /** Money paid now, as a money string. Ignored when paidHow is "full". */
  paidAmount: string;
  /** Only for credit with something paid now. */
  creditMethod: BillMoneyMethod;
  /**
   * Money paid now towards what the shop owed before this bill ("0" = none).
   * Saved as its own payment (not on this bill), so the bill's own paid / due
   * stay the same. At most the old balance.
   */
  oldPaid: string;
  /** How the old balance was paid. */
  oldMethod: BillMoneyMethod;
};

export type BillField = "shopId" | "items" | "payType" | "paidAmount" | "oldPaid";

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export function normalizeBillInput(raw: Record<string, unknown>): BillInput {
  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const payType = str(raw.payType) as BillPayType;
  return {
    shopId: str(raw.shopId),
    items: rawItems.slice(0, MAX_DELIVERY_ITEMS + 1).map((it) => {
      const o = (it ?? {}) as Record<string, unknown>;
      const q = str(String(o.quantity ?? ""));
      return { productId: str(o.productId), quantity: /^\d{1,6}$/.test(q) ? Number(q) : NaN };
    }),
    payType,
    // Credit always means "not paid in full".
    paidHow: payType === "credit" ? "part" : str(raw.paidHow) === "full" ? "full" : "part",
    paidAmount: cleanMoney(raw.paidAmount) || "0",
    creditMethod: str(raw.creditMethod) === "online" ? "online" : "cash",
    oldPaid: cleanMoney(raw.oldPaid) || "0",
    oldMethod: str(raw.oldMethod) === "online" ? "online" : "cash",
  };
}

/** Shape checks only (prices and ids are checked on the server). */
export function validateBillShape(input: BillInput): BillField | null {
  if (!input.shopId) return "shopId";
  if (input.items.length === 0 || input.items.length > MAX_DELIVERY_ITEMS) return "items";
  const seen = new Set<string>();
  for (const it of input.items) {
    if (!it.productId || seen.has(it.productId)) return "items";
    seen.add(it.productId);
    if (!Number.isInteger(it.quantity) || it.quantity < 1 || it.quantity > MAX_QUANTITY) return "items";
  }
  if (!(BILL_PAY_TYPES as readonly string[]).includes(input.payType)) return "payType";
  if (input.paidHow === "part" && !isMoney(input.paidAmount)) return "paidAmount";
  if (!isMoney(input.oldPaid)) return "oldPaid";
  return null;
}

/**
 * The old-balance payment in paise, or null if it doesn't fit: 0 (none) up to
 * what the shop owed before this bill (`owedPaise`; nothing if it owed nothing).
 */
export function oldPaidPaise(oldPaid: string, owedPaise: bigint): bigint | null {
  if (!isMoney(oldPaid)) return null;
  const paid = toPaise(oldPaid);
  if (paid < BigInt(0) || paid > (owedPaise > BigInt(0) ? owedPaise : BigInt(0))) return null;
  return paid;
}

/**
 * How much is paid now, in paise, for a bill of `totalPaise`, or null if the
 * amount doesn't fit the choice:
 *   cash/online + full  → the whole total
 *   cash/online + part  → more than 0 and less than the total
 *   credit              → 0 up to (not including) the total
 */
export function paidNowPaise(input: Pick<BillInput, "payType" | "paidHow" | "paidAmount">, totalPaise: bigint): bigint | null {
  if (input.payType !== "credit" && input.paidHow === "full") return totalPaise;
  if (!isMoney(input.paidAmount)) return null;
  const paid = toPaise(input.paidAmount);
  const min = input.payType === "credit" ? BigInt(0) : BigInt(1);
  if (paid < min || paid >= totalPaise) return null;
  return paid;
}

/** The payments.method value for a cash / online choice. */
export function moneyMethod(m: BillMoneyMethod): "cash" | "upi" {
  return m === "online" ? "upi" : "cash";
}

/** The payments.method value for the money paid now. */
export function billPaymentMethod(input: Pick<BillInput, "payType" | "creditMethod">): "cash" | "upi" {
  return moneyMethod(input.payType === "credit" ? input.creditMethod : input.payType);
}
