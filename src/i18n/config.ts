// Shared by server and client code.
export const LOCALES = ["en", "hi"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "lang";

export const isLocale = (value: unknown): value is Locale =>
  typeof value === "string" && (LOCALES as readonly string[]).includes(value);

/** Each language's own name plus its English name, for the language pickers. */
export const LANGUAGES: readonly { code: Locale; native: string; label: string }[] = [
  { code: "en", native: "English", label: "English" },
  { code: "hi", native: "हिन्दी", label: "Hindi" },
];

/**
 * Client only: remember the chosen language for a year. Server code reads it
 * via cookies(); once it is set, /language is skipped (see src/proxy.ts) and
 * the language can only be changed in Settings.
 */
export function saveLocale(locale: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
}
