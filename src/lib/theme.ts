// Colour theme (light / dark / follow the device). Shared by server and client.
//
// The choice lives in a cookie and is applied as `data-theme` on <html> by an
// inline script in the root layout, before the first paint, so there is no
// flash and pages stay statically prerendered (see
// node_modules/next/dist/docs/01-app/02-guides/preventing-flash-before-hydration.md).
// The colours themselves are in globals.css.

export const THEMES = ["light", "dark", "system"] as const;
export type Theme = (typeof THEMES)[number];
export const DEFAULT_THEME: Theme = "light";
export const THEME_COOKIE = "theme";

export const isTheme = (value: unknown): value is Theme =>
  typeof value === "string" && (THEMES as readonly string[]).includes(value);

/** Runs in <head> before paint. Keep it tiny and dependency-free. */
export const THEME_SCRIPT = `(function(){try{var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=(${THEMES.join("|")})(?:;|$)/);if(m)document.documentElement.setAttribute("data-theme",m[1])}catch(e){}})()`;

/** Client only: the saved theme, or the default. */
export function readTheme(): Theme {
  const m = document.cookie.match(new RegExp(`(?:^|; )${THEME_COOKIE}=([^;]*)`));
  const value = m ? decodeURIComponent(m[1]) : null;
  return isTheme(value) ? value : DEFAULT_THEME;
}

/** Client only: apply right away and remember for a year. */
export function saveTheme(theme: Theme) {
  document.documentElement.setAttribute("data-theme", theme);
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
}
