import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { shops } from "@/db/schema";
import { getStoreScope } from "@/lib/selected-store";
import { sortAlphabetically } from "@/lib/sort";

export type ShopRow = { id: string; firmName: string; firmAddress: string; ownerName: string; mobile: string; openingBalance: string };

/** Shops of the current store, sorted A→Z by firm name. Tenant and store come from the session only. */
export async function listShops(): Promise<ShopRow[]> {
  const scope = await getStoreScope();
  if (!scope) return [];
  const rows = await db
    .select({
      id: shops.id,
      firmName: shops.firmName,
      firmAddress: shops.firmAddress,
      ownerName: shops.ownerName,
      mobile: shops.mobile,
      openingBalance: shops.openingBalance,
    })
    .from(shops)
    .where(and(eq(shops.organizationId, scope.orgId), eq(shops.storeId, scope.storeId)));
  return sortAlphabetically(rows, (r) => r.firmName);
}
