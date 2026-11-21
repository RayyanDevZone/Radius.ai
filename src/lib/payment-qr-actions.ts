"use server";

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { organizationProfile } from "@/db/schema";
import { AuthContextError, requireOwner } from "@/lib/auth-context";
import { isValidPaymentQr } from "@/lib/payment-qr";

export type PaymentQrResult =
  | { ok: true }
  | { ok: false; error: "invalid_image" | "forbidden" | "failed" };

async function ownerOrgId(): Promise<string | null> {
  try {
    return (await requireOwner()).orgId;
  } catch (err) {
    if (err instanceof AuthContextError) return null;
    throw err;
  }
}

/**
 * Saves (or replaces) the business's payment QR image. Owners only; the
 * tenant comes from requireOwner(), never from the input. The Profile page
 * refreshes itself (router.refresh()) afterwards.
 */
export async function savePaymentQr(image: unknown): Promise<PaymentQrResult> {
  const orgId = await ownerOrgId();
  if (!orgId) return { ok: false, error: "forbidden" };
  if (!isValidPaymentQr(image)) return { ok: false, error: "invalid_image" };

  try {
    await db
      .insert(organizationProfile)
      .values({ organizationId: orgId, paymentQr: image })
      .onConflictDoUpdate({ target: organizationProfile.organizationId, set: { paymentQr: image } });
  } catch (err) {
    console.error("savePaymentQr failed", err);
    return { ok: false, error: "failed" };
  }
  return { ok: true };
}

/** Removes the business's payment QR. Owners only. */
export async function removePaymentQr(): Promise<PaymentQrResult> {
  const orgId = await ownerOrgId();
  if (!orgId) return { ok: false, error: "forbidden" };

  try {
    await db
      .update(organizationProfile)
      .set({ paymentQr: null })
      .where(eq(organizationProfile.organizationId, orgId));
  } catch (err) {
    console.error("removePaymentQr failed", err);
    return { ok: false, error: "failed" };
  }
  return { ok: true };
}
