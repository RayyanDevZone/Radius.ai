import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { vehicles } from "@/db/schema";
import { getStoreScope } from "@/lib/selected-store";
import { sortAlphabetically } from "@/lib/sort";
import type { VehicleType } from "@/lib/vehicles";

export type VehicleRow = { id: string; number: string; type: VehicleType };

/** Vehicles of the current store, sorted A→Z by number. Tenant and store come from the session only. */
export async function listVehicles(): Promise<VehicleRow[]> {
  const scope = await getStoreScope();
  if (!scope) return [];
  const rows = await db
    .select({ id: vehicles.id, number: vehicles.number, type: vehicles.type })
    .from(vehicles)
    .where(and(eq(vehicles.organizationId, scope.orgId), eq(vehicles.storeId, scope.storeId)));
  // The check constraint guarantees `type`.
  return sortAlphabetically(rows as VehicleRow[], (r) => r.number);
}
