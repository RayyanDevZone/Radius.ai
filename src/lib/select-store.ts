"use server";

import { cookies } from "next/headers";
import { listStores } from "@/lib/stores-data";
import { SELECTED_STORE_COOKIE, SELECTED_STORE_COOKIE_OPTIONS } from "@/lib/selected-store";

/**
 * Remembers which store the side-menu picker shows. Only ids of stores the
 * user may see are accepted (listStores() is tenant-scoped through the
 * session, and returns only an employee's own store). Setting the cookie makes Next.js re-render the current page, so
 * the new store shows up right away.
 */
export async function selectStore(storeId: string): Promise<{ ok: boolean }> {
  const stores = await listStores();
  if (!stores.some((s) => s.id === storeId)) return { ok: false };

  (await cookies()).set(SELECTED_STORE_COOKIE, storeId, SELECTED_STORE_COOKIE_OPTIONS);
  return { ok: true };
}
