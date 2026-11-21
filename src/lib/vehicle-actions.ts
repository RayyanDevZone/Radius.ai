"use server";

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { vehicles } from "@/db/schema";
import { storeScopeOrError } from "@/lib/selected-store";
import { normalizeVehicleInput, validateVehicleInput, type VehicleField } from "@/lib/vehicles";
import { isUuid, type DeleteResult } from "@/lib/row-action-result";

export type AddVehicleResult =
  | { ok: true }
  | { ok: false; error: "invalid_input"; field: VehicleField }
  /** This business already has a vehicle with this number. */
  | { ok: false; error: "taken" }
  | { ok: false; error: "forbidden" }
  /** The business has no store yet. */
  | { ok: false; error: "no_store" }
  | { ok: false; error: "failed" };

export type UpdateVehicleResult = AddVehicleResult | { ok: false; error: "not_found" };

/** Postgres unique_violation on the per-business vehicle number index. */
function isNumberTaken(err: unknown) {
  const e = err as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
  const pg = e?.cause?.code ? e.cause : e;
  return pg?.code === "23505" && pg?.constraint === "vehicles_organization_id_number_key";
}

/**
 * Adds a vehicle to the store picked in the side menu. Owners only. The tenant comes from
 * the session (storeScopeOrError()), never from the input.
 */
export async function addVehicle(raw: Record<string, unknown>): Promise<AddVehicleResult> {
  const scope = await storeScopeOrError(true);
  if (typeof scope === "string") return { ok: false, error: scope };
  const { orgId, storeId } = scope;

  const input = normalizeVehicleInput(raw ?? {});
  const invalid = validateVehicleInput(input);
  if (invalid) return { ok: false, error: "invalid_input", field: invalid };

  try {
    await db.insert(vehicles).values({ ...input, organizationId: orgId, storeId });
  } catch (err) {
    if (isNumberTaken(err)) return { ok: false, error: "taken" };
    console.error("addVehicle failed", err);
    return { ok: false, error: "failed" };
  }

  // The popup refreshes the list itself (router.refresh()) after it closes,
  // so a slow page re-render never keeps the Save button spinning.
  return { ok: true };
}

/** Updates one vehicle of the current store. Owners only; one from another store or business is "not_found". */
export async function updateVehicle(id: string, raw: Record<string, unknown>): Promise<UpdateVehicleResult> {
  const scope = await storeScopeOrError(true);
  if (typeof scope === "string") return { ok: false, error: scope };
  const { orgId, storeId } = scope;
  if (!isUuid(id)) return { ok: false, error: "not_found" };

  const input = normalizeVehicleInput(raw ?? {});
  const invalid = validateVehicleInput(input);
  if (invalid) return { ok: false, error: "invalid_input", field: invalid };

  try {
    const rows = await db
      .update(vehicles)
      .set(input)
      .where(and(eq(vehicles.id, id), eq(vehicles.organizationId, orgId), eq(vehicles.storeId, storeId)))
      .returning({ id: vehicles.id });
    return rows.length ? { ok: true } : { ok: false, error: "not_found" };
  } catch (err) {
    if (isNumberTaken(err)) return { ok: false, error: "taken" };
    console.error("updateVehicle failed", err);
    return { ok: false, error: "failed" };
  }
}

/** Deletes one vehicle of the current store. Owners only. */
export async function deleteVehicle(id: string): Promise<DeleteResult> {
  const scope = await storeScopeOrError(true);
  if (typeof scope === "string") return { ok: false, error: scope === "forbidden" ? "forbidden" : "not_found" };
  const { orgId, storeId } = scope;
  if (!isUuid(id)) return { ok: false, error: "not_found" };

  try {
    const rows = await db
      .delete(vehicles)
      .where(and(eq(vehicles.id, id), eq(vehicles.organizationId, orgId), eq(vehicles.storeId, storeId)))
      .returning({ id: vehicles.id });
    return rows.length ? { ok: true } : { ok: false, error: "not_found" };
  } catch (err) {
    console.error("deleteVehicle failed", err);
    return { ok: false, error: "failed" };
  }
}
