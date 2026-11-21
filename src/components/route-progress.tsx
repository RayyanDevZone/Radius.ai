"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * Glowing "beam" across the top of the screen while a link navigation is in
 * flight. Starts on any same-origin <a> click, finishes when the URL changes.
 */
export function RouteProgress() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const url = `${pathname}?${search}`;
  // The URL we were on when the click happened; null = idle.
  const [from, setFrom] = useState<string | null>(null);
  const landed = from !== null && from !== url;

  // Let the finish animation play, then hide.
  useEffect(() => {
    if (!landed) return;
    const t = window.setTimeout(() => setFrom(null), 450);
    return () => window.clearTimeout(t);
  }, [landed]);

  // Safety net: never leave the bar stuck if a navigation is aborted.
  useEffect(() => {
    if (from === null || landed) return;
    const t = window.setTimeout(() => setFrom(null), 15000);
    return () => window.clearTimeout(t);
  }, [from, landed]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const next = new URL(a.href, location.href);
      if (next.origin !== location.origin) return;
      // Same page (or just a #hash jump) → nothing to wait for.
      if (next.pathname === location.pathname && next.search === location.search) return;
      setFrom(`${location.pathname}?${new URLSearchParams(location.search).toString()}`);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  if (from === null) return null;
  return (
    <div aria-hidden className={`route-progress ${landed ? "is-done" : ""}`}>
      <div className="route-progress-bar" />
    </div>
  );
}
