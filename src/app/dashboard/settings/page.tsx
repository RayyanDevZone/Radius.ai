import { Suspense } from "react";
import { getI18n } from "@/i18n/server";
import { getPageContext } from "@/lib/auth-context";
import { SectionSkeleton } from "../_components/section-skeleton";
import { ExportData } from "./export-data";
import { LanguageSetting } from "./language-setting";
import { ThemePicker } from "./theme-picker";

// The dashboard layout already redirected anyone without a session or business.
async function SettingsContent() {
  // Read the language cookie first: it marks the page as request-time, so the
  // session check after it never runs during prerendering.
  const { locale, t } = await getI18n();
  const { role } = await getPageContext();
  const s = t.dashboard.settings;

  return (
    <section aria-labelledby="settings-title" className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 id="settings-title" className="text-3xl sm:text-4xl">
          {s.title}
        </h1>
        <p className="text-muted">{s.intro}</p>
      </div>

      <section aria-labelledby="appearance-title" className="flex flex-col gap-4 rounded-2xl border border-accent-strong/60 bg-surface/70 p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-1">
          <h2 id="appearance-title" className="text-2xl">
            {s.appearance.title}
          </h2>
          <p className="text-sm text-muted">{s.appearance.hint}</p>
        </div>
        <ThemePicker labels={s.appearance} />
      </section>

      <section aria-labelledby="language-title" className="flex flex-col gap-4 rounded-2xl border border-accent-strong/60 bg-surface/70 p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-1">
          <h2 id="language-title" className="text-2xl">
            {s.language.title}
          </h2>
          <p className="text-sm text-muted">{s.language.hint}</p>
        </div>
        <LanguageSetting current={locale} label={s.language.title} />
      </section>

      {role === "owner" && (
        <section aria-labelledby="export-title" className="flex flex-col gap-4 rounded-2xl border border-accent-strong/60 bg-surface/70 p-5 shadow-sm sm:p-6">
          <div className="flex flex-col gap-1">
            <h2 id="export-title" className="text-2xl">
              {s.exportData.title}
            </h2>
            <p className="text-sm text-muted">{s.exportData.hint}</p>
          </div>
          <ExportData labels={s.exportData} />
        </section>
      )}
    </section>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<SectionSkeleton />}>
      <SettingsContent />
    </Suspense>
  );
}
