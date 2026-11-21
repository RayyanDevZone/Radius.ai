"use server";

import { cookies } from "next/headers";
import { db } from "@/db";
import { stores } from "@/db/schema";
import { AuthContextError, requireOwner } from "@/lib/auth-context";
import { SELECTED_STORE_COOKIE, SELECTED_STORE_COOKIE_OPTIONS } from "@/lib/selected-store";
import { normalizeStoreInput, validateStoreInput, type StoreField } from "@/lib/stores";

export type AddStoreResult =
  | { ok: true }
  | { ok: false; error: "invalid_input"; field: StoreField }
  /** This business already has a store with this name. */
  | { ok: false; error: "taken" }
  | { ok: false; error: "forbidden" }
  | { ok: false; error: "failed" };

/** Postgres unique_violation on the per-business store name index. */
function isNameTaken(err: unknown) {
  const e = err as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
  const pg = e?.cause?.code ? e.cause : e;
  return pg?.code === "23505" && pg?.constraint === "stores_organization_id_name_key";
}

/**
 * Adds a store to the current business and switches the side menu to it, so
 * the owner can start adding its products, shops and employees right away.
 * Owners only; the tenant comes from requireOwner(), never from the input.
 */
export async function addStore(raw: Record<string, unknown>): Promise<AddStoreResult> {
  let orgId: string;
  try {
    ({ orgId } = await requireOwner());
  } catch (err) {
    if (err instanceof AuthContextError) return { ok: false, error: "forbidden" };
    throw err;
  }

  const input = normalizeStoreInput(raw ?? {});
  const invalid = validateStoreInput(input);
  if (invalid) return { ok: false, error: "invalid_input", field: invalid };

  try {
    const [row] = await db
      .insert(stores)
      .values({ ...input, organizationId: orgId })
      .returning({ id: stores.id });
    (await cookies()).set(SELECTED_STORE_COOKIE, row.id, SELECTED_STORE_COOKIE_OPTIONS);
  } catch (err) {
    if (isNameTaken(err)) return { ok: false, error: "taken" };
    console.error("addStore failed", err);
    return { ok: false, error: "failed" };
  }
  return { ok: true };
}
