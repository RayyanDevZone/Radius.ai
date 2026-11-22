"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { InlineLoader } from "@/components/loader";
import { LANGUAGES, saveLocale, type Locale } from "@/i18n/config";

// The only place to change the language after the first-run picker (/language).
export function LanguageSetting({ current, label }: { current: Locale; label: string }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Locale>(current);
  const [pending, startTransition] = useTransition();

  function choose(locale: Locale) {
    if (locale === picked) return;
    setPicked(locale);
    saveLocale(locale);
    startTransition(() => router.refresh()); // re-render server components in the new language
  }

  return (
    <div role="radiogroup" aria-label={label} aria-busy={pending || undefined} className="grid grid-cols-1 gap-3 sm:grid-cols-2" data-testid="language-setting">
      {LANGUAGES.map((lang) => {
        const selected = picked === lang.code;
        return (
          <button
            key={lang.code}
            type="button"
            role="radio"
            aria-checked={selected}
            lang={lang.code}
            onClick={() => choose(lang.code)}
            disabled={pending}
            data-testid={`language-${lang.code}`}
            className={`relative flex flex-col items-start gap-1 rounded-2xl border px-5 py-4 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-strong disabled:cursor-wait ${
              selected ? "border-foreground bg-accent/60 shadow-sm" : "border-accent-strong/60 bg-surface/70 hover:bg-accent/40"
            }`}
          >
            <span className="font-serif text-2xl leading-tight">{lang.native}</span>
            <span lang="en" className="text-xs font-medium uppercase tracking-[0.2em] text-muted">
              {lang.label}
            </span>
            <span
              aria-hidden
              className={`absolute right-4 top-4 flex h-5 w-5 items-center justify-center rounded-full border text-[11px] transition ${
                selected ? "border-foreground bg-foreground text-background" : "border-accent-strong text-transparent"
              }`}
            >
              {selected && pending ? <InlineLoader className="text-[11px]" /> : "✓"}
            </span>
          </button>
        );
      })}
    </div>
  );
}
