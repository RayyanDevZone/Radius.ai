import "server-only";
import { and, asc, eq, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { stores } from "@/db/schema";
import { getContext } from "@/lib/auth-context";

export type StoreRow = { id: string; name: string; address: string | null; firmNumber: string | null };

/**
 * The store an employee works in, as a SQL expression: their
 * employee_profile.store_id, or (for older email-only accounts that have no
 * profile) the business's first store. `userId` may be a column or a value.
 * Owners aren't tied to a store; don't use this for them.
 */
export function employeeStoreIdSql(orgId: string, userId: SQL | string): SQL {
  return sql`coalesce(
    (select ep.store_id from employee_profile ep where ep.user_id = ${userId} and ep.organization_id = ${orgId}),
    (select st.id from stores st where st.organization_id = ${orgId} order by st.created_at limit 1)
  )`;
}

/**
 * Stores the signed-in user may see. The tenant comes from the session only.
 *  - Owner: every store of the business.
 *  - Employee: only the store they were added to.
 */
export async function listStores(): Promise<StoreRow[]> {
  const { orgId, role, userId } = await getContext();
  return db
    .select({ id: stores.id, name: stores.name, address: stores.address, firmNumber: stores.firmNumber })
    .from(stores)
    .where(
      and(
        eq(stores.organizationId, orgId),
        role === "owner" ? undefined : sql`${stores.id} = ${employeeStoreIdSql(orgId, userId)}`,
      ),
    )
    .orderBy(asc(stores.createdAt));
}
