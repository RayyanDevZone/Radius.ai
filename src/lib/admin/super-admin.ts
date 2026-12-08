import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth/server";
import { db } from "@/db";
import { authUser } from "@/db/auth-schema";

/**
 * The platform's super admin: whoever runs Radius itself, not a business
 * owner. Only they can open /admin, which shows every business's data.
 *
 * Who counts is set on the server only, in the SUPERADMIN_EMAILS environment
 * variable (comma-separated). It is never stored in the database or sent from
 * the browser. Unset = nobody is a super admin.
 *
 * The email is read from neon_auth.user for the session's user id (not from
 * the session payload), and emails are unique there. Create the admin account
 * with `npm run admin:create` BEFORE adding its email here, so nobody else can
 * sign up with that address first.
 */

export type SuperAdmin = { userId: string; email: string };

export class SuperAdminError extends Error {
  constructor(public readonly code: "UNAUTHENTICATED" | "FORBIDDEN") {
    super(code);
    this.name = "SuperAdminError";
  }
}

function superAdminEmails(): Set<string> {
  return new Set(
    (process.env.SUPERADMIN_EMAILS ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

/** The super admin with this user id, or null if they aren't one. */
async function superAdminFor(userId: string): Promise<SuperAdmin | null> {
  const allowed = superAdminEmails();
  if (allowed.size === 0) return null;
  const [user] = await db.select({ email: authUser.email }).from(authUser).where(eq(authUser.id, userId)).limit(1);
  return user && allowed.has(user.email.toLowerCase()) ? { userId, email: user.email } : null;
}

/** True if this user id is a super admin. */
export async function isSuperAdmin(userId: string): Promise<boolean> {
  return (await superAdminFor(userId)) !== null;
}

/** The signed-in super admin; "signed_out" with no session; null for anyone else. Cached per request. */
export const getSuperAdmin = cache(async (): Promise<SuperAdmin | "signed_out" | null> => {
  const { data: session } = await auth.getSession();
  const userId = session?.user?.id;
  return userId ? superAdminFor(userId) : "signed_out";
});

/**
 * For /admin pages. Not signed in → /login. Signed in but not a super admin →
 * 404, so the console's existence isn't revealed.
 */
export async function requireSuperAdminPage(): Promise<SuperAdmin> {
  const admin = await getSuperAdmin();
  if (admin === "signed_out") redirect("/login");
  if (!admin) notFound();
  return admin;
}

/** For server actions and route handlers under /admin. */
export async function requireSuperAdmin(): Promise<SuperAdmin> {
  const admin = await getSuperAdmin();
  if (admin === "signed_out") throw new SuperAdminError("UNAUTHENTICATED");
  if (!admin) throw new SuperAdminError("FORBIDDEN");
  return admin;
}
