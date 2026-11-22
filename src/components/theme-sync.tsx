"use client";

import { useLayoutEffect } from "react";
import { readTheme } from "@/lib/theme";

/**
 * The inline script in the root layout sets `data-theme` before paint. In
 * development, Strict Mode's remount resets <html> attributes, so re-apply it
 * here. No-op in production.
 */
export function ThemeSync() {
  useLayoutEffect(() => {
    document.documentElement.setAttribute("data-theme", readTheme());
  }, []);
  return null;
}
