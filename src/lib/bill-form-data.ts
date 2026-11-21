import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { organizationProfile } from "@/db/schema";
import { getContext } from "@/lib/auth-context";
import { listShopBalances } from "@/lib/ledger-data";
import { listProducts } from "@/lib/products-data";
import type { SaleUnit, SizeUnit } from "@/lib/products";
import { listShops } from "@/lib/shops-data";

export type BillShop = { id: string; firmName: string; ownerName: string; mobile: string; address: string; balance: string };
export type BillProduct = { id: string; name: string; price: string; sizeValue: string; sizeUnit: SizeUnit; unit: SaleUnit | null };

/** The business's payment QR (data: URL) from Profile, or null. Tenant from the session only. */
async function getPaymentQr(): Promise<string | null> {
  const { orgId } = await getContext();
  const [row] = await db
    .select({ paymentQr: organizationProfile.paymentQr })
    .from(organizationProfile)
    .where(eq(organizationProfile.organizationId, orgId))
    .limit(1);
  return row?.paymentQr ?? null;
}

/** Shops (with what each owes now), products and the payment QR for the bill screen. Any member of the business. */
export async function getBillFormData(): Promise<{ shops: BillShop[]; products: BillProduct[]; paymentQr: string | null }> {
  const [shops, balances, products, paymentQr] = await Promise.all([listShops(), listShopBalances(), listProducts(), getPaymentQr()]);
  const owed = new Map(balances.map((b) => [b.shopId, b.balance]));
  return {
    shops: shops.map((s) => ({
      id: s.id,
      firmName: s.firmName,
      ownerName: s.ownerName,
      mobile: s.mobile,
      address: s.firmAddress,
      balance: owed.get(s.id) ?? "0",
    })),
    products: products.map((p) => ({ id: p.id, name: p.name, price: p.price, sizeValue: p.sizeValue, sizeUnit: p.sizeUnit, unit: p.unit })),
    paymentQr,
  };
}
