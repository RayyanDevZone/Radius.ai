"use server";

import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { dispatchItems, dispatches, products, stock, vehicles } from "@/db/schema";
import {
  checkReturned,
  normalizeInwardInput,
  normalizeOutwardInput,
  validateInwardInput,
  validateOutwardInput,
  type InwardField,
  type OutwardField,
} from "@/lib/dispatch";
import { isUuid } from "@/lib/row-action-result";
import { storeScopeOrError } from "@/lib/selected-store";

type Common = { ok: false; error: "no_store" | "forbidden" | "failed" };

export type OutwardResult =
  | { ok: true; id: string; number: number }
  | { ok: false; error: "invalid_input"; field: OutwardField }
  /** The vehicle already has a trip out: save its inward bill first. */
  | { ok: false; error: "vehicle_out" }
  | Common;

export type InwardResult =
  | { ok: true; id: string; number: number }
  | { ok: false; error: "invalid_input"; field: InwardField }
  /** The trip isn't out any more (inward already saved, or cancelled). */
  | { ok: false; error: "not_out" }
  | Common;

export type CancelResult = { ok: true } | { ok: false; error: "not_out" } | Common;

/** Postgres unique_violation, e.g. a second trip out for the same vehicle. */
const isUniqueViolation = (err: unknown) => {
  for (let e = err as { code?: string; cause?: unknown } | undefined; e; e = e.cause as typeof e) {
    if (e.code === "23505") return true;
  }
  return false;
};

/**
 * Outward bill: a vehicle of the current store leaves the godown with these
 * products. Stock is not changed until its inward bill. Owners only.
 */
export async function createOutward(raw: Record<string, unknown>): Promise<OutwardResult> {
  const ctx = await storeScopeOrError(true);
  if (typeof ctx === "string") return { ok: false, error: ctx };

  const input = normalizeOutwardInput(raw ?? {});
  const invalid = validateOutwardInput(input);
  if (invalid) return { ok: false, error: "invalid_input", field: invalid };
  if (!isUuid(input.vehicleId)) return { ok: false, error: "invalid_input", field: "vehicleId" };
  const productIds = input.items.map((i) => i.productId);
  if (!productIds.every(isUuid)) return { ok: false, error: "invalid_input", field: "items" };

  try {
    const [[vehicle], productRows] = await Promise.all([
      db
        .select({ id: vehicles.id, number: vehicles.number })
        .from(vehicles)
        .where(and(eq(vehicles.id, input.vehicleId), eq(vehicles.organizationId, ctx.orgId), eq(vehicles.storeId, ctx.storeId)))
        .limit(1),
      db
        .select({ id: products.id, name: products.name })
        .from(products)
        .where(and(inArray(products.id, productIds), eq(products.organizationId, ctx.orgId), eq(products.storeId, ctx.storeId))),
    ]);
    if (!vehicle) return { ok: false, error: "invalid_input", field: "vehicleId" };
    if (productRows.length !== productIds.length) return { ok: false, error: "invalid_input", field: "items" };
    const nameOf = new Map(productRows.map((p) => [p.id, p.name]));

    const saved = await db.transaction(async (tx) => {
      // One number at a time per business, so two saves never get the same #.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`dispatches:${ctx.orgId}`}))`);
      const [open] = await tx
        .select({ id: dispatches.id })
        .from(dispatches)
        .where(and(eq(dispatches.vehicleId, vehicle.id), eq(dispatches.organizationId, ctx.orgId), eq(dispatches.status, "out")))
        .limit(1);
      if (open) return null;

      const [{ next }] = await tx
        .select({ next: sql<number>`coalesce(max(${dispatches.number}), 0) + 1` })
        .from(dispatches)
        .where(eq(dispatches.organizationId, ctx.orgId));
      const [row] = await tx
        .insert(dispatches)
        .values({
          organizationId: ctx.orgId,
          number: Number(next),
          storeId: ctx.storeId,
          vehicleId: vehicle.id,
          vehicleNumber: vehicle.number,
          status: "out",
          outBy: ctx.userId,
        })
        .returning({ id: dispatches.id, number: dispatches.number });
      await tx.insert(dispatchItems).values(
        input.items.map((i) => ({
          organizationId: ctx.orgId,
          dispatchId: row.id,
          productId: i.productId,
          productName: nameOf.get(i.productId)!,
          quantityOut: i.quantity,
        })),
      );
      return row;
    });
    if (!saved) return { ok: false, error: "vehicle_out" };
    return { ok: true, id: saved.id, number: saved.number };
  } catch (err) {
    // The partial unique index catches two outward saves racing for one vehicle.
    if (isUniqueViolation(err)) return { ok: false, error: "vehicle_out" };
    console.error("createOutward failed", err);
    return { ok: false, error: "failed" };
  }
}

/**
 * Inward bill: the vehicle is back. Records how many of each product came
 * back (and why, optionally), closes the trip, and takes what didn't come
 * back (went out − returned) out of the store's stock. Products not listed
 * count as nothing returned. Owners only.
 */
export async function saveInward(raw: Record<string, unknown>): Promise<InwardResult> {
  const ctx = await storeScopeOrError(true);
  if (typeof ctx === "string") return { ok: false, error: ctx };

  const input = normalizeInwardInput(raw ?? {});
  const invalid = validateInwardInput(input);
  if (invalid) return { ok: false, error: "invalid_input", field: invalid };
  if (!isUuid(input.dispatchId)) return { ok: false, error: "not_out" };

  try {
    return await db.transaction(async (tx): Promise<InwardResult> => {
      // Lock the trip so two inward saves can't both take stock out.
      const [trip] = await tx
        .select({ id: dispatches.id, number: dispatches.number, status: dispatches.status })
        .from(dispatches)
        .where(and(eq(dispatches.id, input.dispatchId), eq(dispatches.organizationId, ctx.orgId), eq(dispatches.storeId, ctx.storeId)))
        .for("update")
        .limit(1);
      if (!trip || trip.status !== "out") return { ok: false, error: "not_out" };

      const items = await tx
        .select({ id: dispatchItems.id, productId: dispatchItems.productId, out: dispatchItems.quantityOut })
        .from(dispatchItems)
        .where(and(eq(dispatchItems.dispatchId, trip.id), eq(dispatchItems.organizationId, ctx.orgId)));
      const given = new Map(input.items.map((i) => [i.itemId, i]));
      // Every line sent must be one of this trip's.
      if (input.items.some((i) => !items.some((it) => it.id === i.itemId))) return { ok: false, error: "invalid_input", field: "items" };

      const lines = items.map((it) => {
        const g = given.get(it.id);
        const returned = g?.returned ?? 0;
        // A reason only means something when something came back.
        return { ...it, returned, reason: returned > 0 && g?.reason ? g.reason : null };
      });
      if (!lines.every((l) => checkReturned(l.returned, l.out))) return { ok: false, error: "invalid_input", field: "items" };

      for (const l of lines) {
        await tx
          .update(dispatchItems)
          .set({ quantityReturned: l.returned, returnReason: l.reason })
          .where(and(eq(dispatchItems.id, l.id), eq(dispatchItems.organizationId, ctx.orgId)));
      }
      await tx
        .update(dispatches)
        .set({ status: "returned", returnedAt: new Date(), returnedBy: ctx.userId })
        .where(and(eq(dispatches.id, trip.id), eq(dispatches.organizationId, ctx.orgId)));

      // What didn't come back leaves the stock. Stock never goes below 0: if
      // more was sold than was recorded, it stops at 0 (stock_quantity_check).
      const used = lines.filter((l): l is typeof l & { productId: string } => l.productId !== null && l.out - l.returned > 0);
      for (const l of used) {
        const sold = l.out - l.returned;
        await tx
          .insert(stock)
          .values({ organizationId: ctx.orgId, storeId: ctx.storeId, productId: l.productId, quantity: 0 })
          .onConflictDoUpdate({
            target: [stock.storeId, stock.productId],
            set: { quantity: sql`greatest(${stock.quantity} - ${sold}, 0)`, updatedAt: new Date() },
          });
      }
      return { ok: true, id: trip.id, number: trip.number };
    });
  } catch (err) {
    console.error("saveInward failed", err);
    return { ok: false, error: "failed" };
  }
}

/**
 * Cancels an outward bill made by mistake, while the vehicle is still out
 * (nothing has touched stock yet). Owners only; current store only.
 */
export async function cancelOutward(id: string): Promise<CancelResult> {
  const ctx = await storeScopeOrError(true);
  if (typeof ctx === "string") return { ok: false, error: ctx };
  if (!isUuid(id)) return { ok: false, error: "not_out" };
  try {
    const rows = await db
      .delete(dispatches)
      .where(and(eq(dispatches.id, id), eq(dispatches.organizationId, ctx.orgId), eq(dispatches.storeId, ctx.storeId), eq(dispatches.status, "out")))
      .returning({ id: dispatches.id });
    return rows.length ? { ok: true } : { ok: false, error: "not_out" };
  } catch (err) {
    console.error("cancelOutward failed", err);
    return { ok: false, error: "failed" };
  }
}
