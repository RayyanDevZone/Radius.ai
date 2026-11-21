"use server";

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { shops } from "@/db/schema";
import { storeScopeOrError } from "@/lib/selected-store";
import { normalizeShopInput, validateShopInput, type ShopField } from "@/lib/shops";
import { isForeignKeyViolation, isUuid, type DeleteResult } from "@/lib/row-action-result";

export type AddShopResult =
  | { ok: true }
  | { ok: false; error: "invalid_input"; field: ShopField }
  | { ok: false; error: "forbidden" }
  /** The business has no store yet. */
  | { ok: false; error: "no_store" }
  | { ok: false; error: "failed" };

export type UpdateShopResult = AddShopResult | { ok: false; error: "not_found" };

/**
 * Adds a shop to the store picked in the side menu. Owners only. Tenant and store come from
 * the session (storeScopeOrError()), never from the input.
 */
export async function addShop(raw: Record<string, unknown>): Promise<AddShopResult> {
  const scope = await storeScopeOrError(true);
  if (typeof scope === "string") return { ok: false, error: scope };
  const { orgId, storeId } = scope;

  const input = normalizeShopInput(raw ?? {});
  const invalid = validateShopInput(input);
  if (invalid) return { ok: false, error: "invalid_input", field: invalid };

  try {
    await db.insert(shops).values({ ...input, organizationId: orgId, storeId });
  } catch (err) {
    console.error("addShop failed", err);
    return { ok: false, error: "failed" };
  }

  // The popup refreshes the list itself (router.refresh()) after it closes,
  // so a slow page re-render never keeps the Save button spinning.
  return { ok: true };
}

/** Updates one shop of the current store. Owners only; one from another store or business is "not_found". */
export async function updateShop(id: string, raw: Record<string, unknown>): Promise<UpdateShopResult> {
  const scope = await storeScopeOrError(true);
  if (typeof scope === "string") return { ok: false, error: scope };
  const { orgId, storeId } = scope;
  if (!isUuid(id)) return { ok: false, error: "not_found" };

  const input = normalizeShopInput(raw ?? {});
  const invalid = validateShopInput(input);
  if (invalid) return { ok: false, error: "invalid_input", field: invalid };

  try {
    const rows = await db
      .update(shops)
      .set(input)
      .where(and(eq(shops.id, id), eq(shops.organizationId, orgId), eq(shops.storeId, storeId)))
      .returning({ id: shops.id });
    return rows.length ? { ok: true } : { ok: false, error: "not_found" };
  } catch (err) {
    console.error("updateShop failed", err);
    return { ok: false, error: "failed" };
  }
}

/** Deletes one shop of the current store. Owners only. */
export async function deleteShop(id: string): Promise<DeleteResult> {
  const scope = await storeScopeOrError(true);
  if (typeof scope === "string") return { ok: false, error: scope === "forbidden" ? "forbidden" : "not_found" };
  const { orgId, storeId } = scope;
  if (!isUuid(id)) return { ok: false, error: "not_found" };

  try {
    const rows = await db
      .delete(shops)
      .where(and(eq(shops.id, id), eq(shops.organizationId, orgId), eq(shops.storeId, storeId)))
      .returning({ id: shops.id });
    return rows.length ? { ok: true } : { ok: false, error: "not_found" };
  } catch (err) {
    // Shops with deliveries or payments are kept: they're part of the books.
    if (isForeignKeyViolation(err)) return { ok: false, error: "in_use" };
    console.error("deleteShop failed", err);
    return { ok: false, error: "failed" };
  }
}
