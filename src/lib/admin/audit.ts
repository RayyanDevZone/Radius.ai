import "server-only";
import { headers } from "next/headers";
import { db } from "@/db";
import { adminAuditLog } from "@/db/schema";
import type { SuperAdmin } from "./super-admin";

export type AdminAction = "overview.view" | "businesses.view" | "business.view" | "users.view" | "system.view" | "audit.view";

/**
 * Records what the super admin looked at or did in /admin (see
 * admin_audit_log in src/db/schema.ts). A failure to log is reported but
 * doesn't block the page.
 */
export async function logAdminAction(
  admin: SuperAdmin,
  action: AdminAction,
  target?: { orgId?: string; detail?: string },
): Promise<void> {
  try {
    const h = await headers();
    const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
    await db.insert(adminAuditLog).values({
      adminUserId: admin.userId,
      adminEmail: admin.email,
      action,
      targetOrgId: target?.orgId ?? null,
      detail: target?.detail?.slice(0, 500) ?? null,
      ipAddress: ip,
    });
  } catch (err) {
    console.error("[admin] audit log write failed", { action, err });
  }
}
