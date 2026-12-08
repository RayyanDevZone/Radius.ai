import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { requireSuperAdminPage } from "@/lib/admin/super-admin";
import { SignOutButton } from "@/app/dashboard/sign-out-button";
import { AdminNav } from "./_components/admin-nav";
import { Skeleton } from "./_components/ui";

export const metadata: Metadata = {
  title: "Radius admin",
  robots: { index: false, follow: false },
};

// Super admin console. Every page and every query re-checks access too
// (src/lib/admin/super-admin.ts); anyone else gets a 404.
async function Frame({ children }: { children: React.ReactNode }) {
  const admin = await requireSuperAdminPage();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 border-b border-foreground/10 bg-background/85 backdrop-blur">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <Link href="/admin" className="flex items-center gap-2">
              <span className="text-xl">Radius</span>
              <span className="rounded-full bg-foreground px-2 py-0.5 text-xs font-medium text-background">Super admin</span>
            </Link>
            <div className="flex min-w-0 items-center gap-3">
              <span className="hidden truncate text-sm text-muted sm:inline">{admin.email}</span>
              <SignOutButton label="Sign out" />
            </div>
          </div>
          <AdminNav />
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6">
          <Skeleton />
        </div>
      }
    >
      <Frame>{children}</Frame>
    </Suspense>
  );
}
