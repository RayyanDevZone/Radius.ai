"use server";

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { products } from "@/db/schema";
import { storeScopeOrError } from "@/lib/selected-store";
import { normalizeProductInput, validateProductInput, type ProductField } from "@/lib/products";
import { isUuid, type DeleteResult } from "@/lib/row-action-result";

export type AddProductResult =
  | { ok: true }
  | { ok: false; error: "invalid_input"; field: ProductField }
  | { ok: false; error: "forbidden" }
  /** The business has no store yet. */
  | { ok: false; error: "no_store" }
  | { ok: false; error: "failed" };

export type UpdateProductResult = AddProductResult | { ok: false; error: "not_found" };

/**
 * Adds a product to the store picked in the side menu. Owners only. The tenant comes from
 * the session (storeScopeOrError()), never from the input.
 */
export async function addProduct(raw: Record<string, unknown>): Promise<AddProductResult> {
  const scope = await storeScopeOrError(true);
  if (typeof scope === "string") return { ok: false, error: scope };
  const { orgId, storeId } = scope;

  const input = normalizeProductInput(raw ?? {});
  const invalid = validateProductInput(input);
  if (invalid) return { ok: false, error: "invalid_input", field: invalid };

  try {
    await db.insert(products).values({ ...input, organizationId: orgId, storeId });
  } catch (err) {
    console.error("addProduct failed", err);
    return { ok: false, error: "failed" };
  }

  // The popup refreshes the list itself (router.refresh()) after it closes,
  // so a slow page re-render never keeps the Save button spinning.
  return { ok: true };
}

/** Updates one product of the current store. Owners only; one from another store or business is "not_found". */
export async function updateProduct(id: string, raw: Record<string, unknown>): Promise<UpdateProductResult> {
  const scope = await storeScopeOrError(true);
  if (typeof scope === "string") return { ok: false, error: scope };
  const { orgId, storeId } = scope;
  if (!isUuid(id)) return { ok: false, error: "not_found" };

  const input = normalizeProductInput(raw ?? {});
  const invalid = validateProductInput(input);
  if (invalid) return { ok: false, error: "invalid_input", field: invalid };

  try {
    const rows = await db
      .update(products)
      .set(input)
      .where(and(eq(products.id, id), eq(products.organizationId, orgId), eq(products.storeId, storeId)))
      .returning({ id: products.id });
    return rows.length ? { ok: true } : { ok: false, error: "not_found" };
  } catch (err) {
    console.error("updateProduct failed", err);
    return { ok: false, error: "failed" };
  }
}

/** Deletes one product of the current store. Owners only. */
export async function deleteProduct(id: string): Promise<DeleteResult> {
  const scope = await storeScopeOrError(true);
  if (typeof scope === "string") return { ok: false, error: scope === "forbidden" ? "forbidden" : "not_found" };
  const { orgId, storeId } = scope;
  if (!isUuid(id)) return { ok: false, error: "not_found" };

  try {
    const rows = await db
      .delete(products)
      .where(and(eq(products.id, id), eq(products.organizationId, orgId), eq(products.storeId, storeId)))
      .returning({ id: products.id });
    return rows.length ? { ok: true } : { ok: false, error: "not_found" };
  } catch (err) {
    console.error("deleteProduct failed", err);
    return { ok: false, error: "failed" };
  }
}
