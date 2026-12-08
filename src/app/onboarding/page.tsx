import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AuthContextError, getContext } from "@/lib/auth-context";
import { getI18n } from "@/i18n/server";
import { getSuperAdmin } from "@/lib/admin/super-admin";
import { OnboardingForm } from "./onboarding-form";
import { PageLoader } from "@/components/loader";

async function OnboardingGate() {
  try {
    await getContext();
  } catch (err) {
    if (!(err instanceof AuthContextError)) throw err;
    if (err.code === "UNAUTHENTICATED") redirect("/login");
    // The super admin has no business of their own: send them to the console.
    const admin = await getSuperAdmin();
    if (admin && admin !== "signed_out") redirect("/admin");
    // NO_ORGANIZATION: the only case where this page is useful.
    const { locale, t } = await getI18n();
    return <OnboardingForm locale={locale} t={t.auth} tOnboarding={t.onboarding} />;
  }
  // Already belongs to a business.
  redirect("/dashboard");
}

export default function OnboardingPage() {
  return (
    <Suspense fallback={<PageLoader fullScreen />}>
      <OnboardingGate />
    </Suspense>
  );
}
