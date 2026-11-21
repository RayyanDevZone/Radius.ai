import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { products } from "@/db/schema";
import { getStoreScope } from "@/lib/selected-store";
import { sortAlphabetically } from "@/lib/sort";
import type { SaleUnit, SizeUnit } from "@/lib/products";

export type ProductRow = {
  id: string;
  name: string;
  /** numeric(10,2) as a string, e.g. "1250.00". */
  price: string;
  sizeValue: string;
  sizeUnit: SizeUnit;
  unit: SaleUnit | null;
  hsnCode: string | null;
};

/**
 * Products of the current store, sorted A→Z by name. Tenant and store come
 * from the session only (getStoreScope()); no store → no products.
 */
export async function listProducts(): Promise<ProductRow[]> {
  const scope = await getStoreScope();
  if (!scope) return [];
  const rows = await db
    .select({
      id: products.id,
      name: products.name,
      price: products.price,
      sizeValue: products.sizeValue,
      sizeUnit: products.sizeUnit,
      unit: products.unit,
      hsnCode: products.hsnCode,
    })
    .from(products)
    .where(and(eq(products.organizationId, scope.orgId), eq(products.storeId, scope.storeId)));
  // The check constraints guarantee these values.
  return sortAlphabetically(rows as ProductRow[], (r) => r.name);
}
