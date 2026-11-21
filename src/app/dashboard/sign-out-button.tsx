"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth/client";
import { InlineLoader } from "@/components/loader";

export function SignOutButton({ label, className }: { label: string; className?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  return (
    <button
      type="button"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        try {
          await authClient.signOut();
        } finally {
          router.push("/login");
          router.refresh();
        }
      }}
      className={
        className ??
        "h-11 shrink-0 rounded-xl border border-foreground/20 px-4 text-sm font-medium transition hover:bg-foreground hover:text-background disabled:opacity-60"
      }
    >
      <span className="inline-flex items-center justify-center gap-2">
        {pending && <InlineLoader />}
        {label}
      </span>
    </button>
  );
}
