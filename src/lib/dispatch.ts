// Dispatch bill rules (owner only). Shared by the dispatch screens (client)
// and the server actions; the server always re-validates.
//
//   Outward  a vehicle leaves the godown loaded: vehicle + products with the
//            quantity loaded. Stock doesn't change yet.
//   Inward   the vehicle is back: for each product that went out, how many
//            came back (0 up to what went out) and, optionally, why. Saving
//            it takes (went out − returned) out of the store's stock.
import { MAX_DELIVERY_ITEMS, MAX_QUANTITY } from "@/lib/deliveries";

export const DISPATCH_STATUSES = ["out", "returned"] as const;
export type DispatchStatus = (typeof DISPATCH_STATUSES)[number];

/** Longest return reason. */
export const RETURN_REASON_MAX = 200;

export type OutwardInput = { vehicleId: string; items: { productId: string; quantity: number }[] };
export type OutwardField = "vehicleId" | "items";

export type InwardInput = { dispatchId: string; items: { itemId: string; returned: number; reason: string }[] };
export type InwardField = "dispatchId" | "items" | "reason";

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
/** "12" → 12; anything else (blank, "1.5", "-1", too long) → NaN. */
const whole = (v: unknown) => {
  const s = str(String(v ?? "")).replace(/,/g, "");
  return /^\d{1,6}$/.test(s) ? Number(s) : NaN;
};

export function normalizeOutwardInput(raw: Record<string, unknown>): OutwardInput {
  const items = Array.isArray(raw.items) ? raw.items : [];
  return {
    vehicleId: str(raw.vehicleId),
    items: items.slice(0, MAX_DELIVERY_ITEMS + 1).map((it) => {
      const o = (it ?? {}) as Record<string, unknown>;
      return { productId: str(o.productId), quantity: whole(o.quantity) };
    }),
  };
}

export function validateOutwardInput(input: OutwardInput): OutwardField | null {
  if (!input.vehicleId) return "vehicleId";
  if (input.items.length === 0 || input.items.length > MAX_DELIVERY_ITEMS) return "items";
  const seen = new Set<string>();
  for (const it of input.items) {
    if (!it.productId || seen.has(it.productId)) return "items";
    seen.add(it.productId);
    if (!Number.isInteger(it.quantity) || it.quantity < 1 || it.quantity > MAX_QUANTITY) return "items";
  }
  return null;
}

export function normalizeInwardInput(raw: Record<string, unknown>): InwardInput {
  const items = Array.isArray(raw.items) ? raw.items : [];
  return {
    dispatchId: str(raw.dispatchId),
    items: items.slice(0, MAX_DELIVERY_ITEMS + 1).map((it) => {
      const o = (it ?? {}) as Record<string, unknown>;
      // A blank returned count means nothing came back.
      const r = str(String(o.returned ?? ""));
      // One line of plain text; whitespace runs collapse.
      return { itemId: str(o.itemId), returned: r === "" ? 0 : whole(r), reason: str(o.reason).replace(/\s+/g, " ") };
    }),
  };
}

/** Shape checks only; "returned ≤ went out" is checked against the saved trip (see checkReturned). */
export function validateInwardInput(input: InwardInput): InwardField | null {
  if (!input.dispatchId) return "dispatchId";
  if (input.items.length > MAX_DELIVERY_ITEMS) return "items";
  const seen = new Set<string>();
  for (const it of input.items) {
    if (!it.itemId || seen.has(it.itemId)) return "items";
    seen.add(it.itemId);
    if (!Number.isInteger(it.returned) || it.returned < 0) return "items";
    if (it.reason.length > RETURN_REASON_MAX) return "reason";
  }
  return null;
}

/** How many came back must be a whole number from 0 up to what went out. */
export const checkReturned = (returned: number, out: number) => Number.isInteger(returned) && returned >= 0 && returned <= out;

/** "18 Nov, 6:45 pm" in the business's time zone. Display only. */
export function formatDateTime(locale: string, iso: string): string {
  return new Intl.DateTimeFormat(locale === "hi" ? "hi-IN" : "en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(new Date(iso));
}
