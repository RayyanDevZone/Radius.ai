import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { AuthContextError, getContext, type TenantContext } from "@/lib/auth-context";
import { listStores, type StoreRow } from "@/lib/stores-data";

/** Cookie holding the id of the store picked in the side menu. */
export const SELECTED_STORE_COOKIE = "store";

export const SELECTED_STORE_COOKIE_OPTIONS = {
  path: "/",
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  maxAge: 60 * 60 * 24 * 365,
} as const;

/**
 * The stores the user may see plus the one whose data is shown.
 *
 *  - Owner: every store of the business; the one picked in the side menu
 *    (cookie) is selected. The cookie is only a preference: the id is accepted
 *    only if it's one of this business's stores, otherwise the first store is
 *    used.
 *  - Employee: only their own store, always selected. They can't switch.
 *
 * `selected` is null only when there is no store to show. Cached per request.
 *
 * Every per-store page, query and write takes the store from here (or from
 * getStoreScope()), never from the URL or a request body.
 */
export const getStoreSelection = cache(
  async (): Promise<{ stores: StoreRow[]; selected: StoreRow | null }> => {
    const [ctx, stores] = await Promise.all([getContext(), listStores()]);
    if (ctx.role !== "owner") return { stores, selected: stores[0] ?? null };

    const wanted = (await cookies()).get(SELECTED_STORE_COOKIE)?.value;
    const selected = stores.find((s) => s.id === wanted) ?? stores[0] ?? null;
    return { stores, selected };
  },
);

/** The tenant plus the store every per-store query and write is limited to. */
export type StoreScope = TenantContext & { storeId: string };

/**
 * The current store scope, or null when there's no store yet (the business
 * hasn't added one). Store-scoped reads return nothing without a store.
 */
export async function getStoreScope(): Promise<StoreScope | null> {
  const [ctx, { selected }] = await Promise.all([getContext(), getStoreSelection()]);
  return selected ? { ...ctx, storeId: selected.id } : null;
}

/**
 * For server actions: the store scope, or the error to return.
 * `ownerOnly` also requires the business owner.
 */
export async function storeScopeOrError(ownerOnly: boolean): Promise<StoreScope | "forbidden" | "no_store"> {
  try {
    const ctx = await getContext();
    if (ownerOnly && ctx.role !== "owner") return "forbidden";
  } catch (err) {
    if (err instanceof AuthContextError) return "forbidden";
    throw err;
  }
  return (await getStoreScope()) ?? "no_store";
}
