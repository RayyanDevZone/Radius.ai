import "server-only";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { authOrganization, authUser } from "@/db/auth-schema";
import { dispatchItems, dispatches, products, stock, stores, vehicles } from "@/db/schema";
import type { DispatchStatus } from "@/lib/dispatch";
import type { SaleUnit } from "@/lib/products";
import { getStoreScope, type StoreScope } from "@/lib/selected-store";
import { sortAlphabetically } from "@/lib/sort";
import type { VehicleType } from "@/lib/vehicles";

// Dispatch bills are owner-only: every read here returns nothing for employees,
// as well as being filtered by the session's organization and store.
async function ownerScope(): Promise<StoreScope | null> {
  const scope = await getStoreScope();
  return scope && scope.role === "owner" ? scope : null;
}

export type DispatchVehicle = { id: string; number: string; type: VehicleType; outDispatchId: string | null };
export type DispatchProduct = { id: string; name: string; unit: SaleUnit | null; inStock: number };

/** Vehicles (with the trip each has out, if any) and products with their stock, for the Outward screen. */
export async function getOutwardFormData(): Promise<{ vehicles: DispatchVehicle[]; products: DispatchProduct[] }> {
  const scope = await ownerScope();
  if (!scope) return { vehicles: [], products: [] };
  const { orgId, storeId } = scope;
  const [vehicleRows, productRows] = await Promise.all([
    db
      .select({ id: vehicles.id, number: vehicles.number, type: vehicles.type, outDispatchId: dispatches.id })
      .from(vehicles)
      .leftJoin(dispatches, and(eq(dispatches.vehicleId, vehicles.id), eq(dispatches.organizationId, orgId), eq(dispatches.status, "out")))
      .where(and(eq(vehicles.organizationId, orgId), eq(vehicles.storeId, storeId))),
    db
      .select({ id: products.id, name: products.name, unit: products.unit, inStock: sql<number>`coalesce(${stock.quantity}, 0)` })
      .from(products)
      .leftJoin(stock, and(eq(stock.productId, products.id), eq(stock.storeId, storeId), eq(stock.organizationId, orgId)))
      .where(and(eq(products.organizationId, orgId), eq(products.storeId, storeId))),
  ]);
  return {
    // The check constraints guarantee the type and unit values.
    vehicles: sortAlphabetically(vehicleRows as DispatchVehicle[], (v) => v.number),
    products: sortAlphabetically(
      productRows.map((p) => ({ ...p, unit: p.unit as SaleUnit | null, inStock: Number(p.inStock) })),
      (p) => p.name,
    ),
  };
}

export type OpenDispatch = {
  id: string;
  number: number;
  vehicleNumber: string;
  outAt: string;
  items: { id: string; name: string; unit: SaleUnit | null; out: number }[];
};

/** Trips that are out now (vehicle not back yet), oldest first, with what went out: the Inward screen. */
export async function listOpenDispatches(): Promise<OpenDispatch[]> {
  const scope = await ownerScope();
  if (!scope) return [];
  const { orgId, storeId } = scope;
  const rows = await db
    .select({
      id: dispatches.id,
      number: dispatches.number,
      vehicleNumber: dispatches.vehicleNumber,
      outAt: dispatches.outAt,
      itemId: dispatchItems.id,
      name: dispatchItems.productName,
      unit: products.unit,
      out: dispatchItems.quantityOut,
    })
    .from(dispatches)
    .innerJoin(dispatchItems, and(eq(dispatchItems.dispatchId, dispatches.id), eq(dispatchItems.organizationId, orgId)))
    .leftJoin(products, and(eq(products.id, dispatchItems.productId), eq(products.organizationId, orgId)))
    .where(and(eq(dispatches.organizationId, orgId), eq(dispatches.storeId, storeId), eq(dispatches.status, "out")))
    .orderBy(asc(dispatches.outAt), asc(dispatchItems.productName));

  const byId = new Map<string, OpenDispatch>();
  for (const r of rows) {
    let d = byId.get(r.id);
    if (!d) {
      d = { id: r.id, number: r.number, vehicleNumber: r.vehicleNumber, outAt: r.outAt.toISOString(), items: [] };
      byId.set(r.id, d);
    }
    d.items.push({ id: r.itemId, name: r.name, unit: r.unit as SaleUnit | null, out: r.out });
  }
  return [...byId.values()];
}

export type DispatchSummary = {
  id: string;
  number: number;
  vehicleNumber: string;
  status: DispatchStatus;
  outAt: string;
  returnedAt: string | null;
  products: number;
  out: number;
  /** Null while the vehicle is out. */
  returned: number | null;
};

/** The store's latest trips (newest first): the Dispatch bills list. */
export async function listDispatches(limit = 50): Promise<DispatchSummary[]> {
  const scope = await ownerScope();
  if (!scope) return [];
  const { orgId, storeId } = scope;
  const rows = await db
    .select({
      id: dispatches.id,
      number: dispatches.number,
      vehicleNumber: dispatches.vehicleNumber,
      status: dispatches.status,
      outAt: dispatches.outAt,
      returnedAt: dispatches.returnedAt,
      products: sql<number>`count(${dispatchItems.id})::int`,
      out: sql<number>`coalesce(sum(${dispatchItems.quantityOut}), 0)::int`,
      returned: sql<number>`coalesce(sum(${dispatchItems.quantityReturned}), 0)::int`,
    })
    .from(dispatches)
    .leftJoin(dispatchItems, and(eq(dispatchItems.dispatchId, dispatches.id), eq(dispatchItems.organizationId, orgId)))
    .where(and(eq(dispatches.organizationId, orgId), eq(dispatches.storeId, storeId)))
    .groupBy(dispatches.id)
    .orderBy(desc(dispatches.outAt))
    .limit(limit);
  return rows.map((r) => ({
    ...r,
    status: r.status as DispatchStatus,
    outAt: r.outAt.toISOString(),
    returnedAt: r.returnedAt?.toISOString() ?? null,
    products: Number(r.products),
    out: Number(r.out),
    returned: r.status === "returned" ? Number(r.returned) : null,
  }));
}

export type DispatchBill = {
  id: string;
  number: number;
  status: DispatchStatus;
  vehicleNumber: string;
  vehicleType: VehicleType | null;
  outAt: string;
  outBy: string | null;
  returnedAt: string | null;
  returnedBy: string | null;
  business: string;
  store: { name: string; address: string | null };
  items: { name: string; unit: SaleUnit | null; out: number; returned: number | null; reason: string | null }[];
};

/** One trip of the current store with everything printed on its outward / inward bill, or null. */
export async function getDispatchBill(id: string): Promise<DispatchBill | null> {
  const scope = await ownerScope();
  if (!scope) return null;
  const { orgId, storeId } = scope;
  const outUser = alias(authUser, "out_user");
  const inUser = alias(authUser, "in_user");
  const [row] = await db
    .select({
      id: dispatches.id,
      number: dispatches.number,
      status: dispatches.status,
      vehicleNumber: dispatches.vehicleNumber,
      vehicleType: vehicles.type,
      outAt: dispatches.outAt,
      returnedAt: dispatches.returnedAt,
      outBy: outUser.name,
      returnedBy: inUser.name,
      business: authOrganization.name,
      storeName: stores.name,
      storeAddress: stores.address,
    })
    .from(dispatches)
    .innerJoin(stores, and(eq(stores.id, dispatches.storeId), eq(stores.organizationId, orgId)))
    .innerJoin(authOrganization, eq(authOrganization.id, dispatches.organizationId))
    .leftJoin(vehicles, and(eq(vehicles.id, dispatches.vehicleId), eq(vehicles.organizationId, orgId)))
    .leftJoin(outUser, eq(outUser.id, dispatches.outBy))
    .leftJoin(inUser, eq(inUser.id, dispatches.returnedBy))
    .where(and(eq(dispatches.id, id), eq(dispatches.organizationId, orgId), eq(dispatches.storeId, storeId)))
    .limit(1);
  if (!row) return null;

  const items = await db
    .select({
      name: dispatchItems.productName,
      unit: products.unit,
      out: dispatchItems.quantityOut,
      returned: dispatchItems.quantityReturned,
      reason: dispatchItems.returnReason,
    })
    .from(dispatchItems)
    .leftJoin(products, and(eq(products.id, dispatchItems.productId), eq(products.organizationId, orgId)))
    .where(and(eq(dispatchItems.dispatchId, id), eq(dispatchItems.organizationId, orgId)))
    .orderBy(asc(dispatchItems.productName));

  return {
    id: row.id,
    number: row.number,
    status: row.status as DispatchStatus,
    vehicleNumber: row.vehicleNumber,
    vehicleType: (row.vehicleType as VehicleType | null) ?? null,
    outAt: row.outAt.toISOString(),
    outBy: row.outBy,
    returnedAt: row.returnedAt?.toISOString() ?? null,
    returnedBy: row.returnedBy,
    business: row.business,
    store: { name: row.storeName, address: row.storeAddress },
    items: items.map((i) => ({ ...i, unit: i.unit as SaleUnit | null })),
  };
}
