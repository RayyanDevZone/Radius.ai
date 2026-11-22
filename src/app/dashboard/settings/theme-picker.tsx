"use client";

import { useState, useSyncExternalStore } from "react";
import { readTheme, saveTheme, type Theme } from "@/lib/theme";

type Labels = Record<Theme | `${Theme}Hint`, string> & { title: string };

// Little "screen" previews: page colour, a card, and a line of text.
const PREVIEW: Record<Theme, { page: string; card: string; ink: string }> = {
  light: { page: "#faf8f3", card: "#ffffff", ink: "#1f3a2b" },
  dark: { page: "#0f1a14", card: "#16261d", ink: "#e3eee6" },
  system: { page: "#faf8f3", card: "#ffffff", ink: "#1f3a2b" },
};

const OPTIONS: Theme[] = ["light", "dark", "system"];

// The cookie can't be read during server rendering, so the server and the
// first client render show nothing selected; the real value fills in on hydrate.
const subscribe = () => () => {};

export function ThemePicker({ labels }: { labels: Labels }) {
  const saved = useSyncExternalStore(subscribe, readTheme, () => null);
  const [picked, setPicked] = useState<Theme | null>(null);
  const current = picked ?? saved;

  function choose(theme: Theme) {
    saveTheme(theme);
    setPicked(theme);
  }

  return (
    <div role="radiogroup" aria-label={labels.title} className="grid grid-cols-1 gap-3 sm:grid-cols-3" data-testid="theme-picker">
      {OPTIONS.map((theme) => {
        const selected = current === theme;
        const p = PREVIEW[theme];
        return (
          <button
            key={theme}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => choose(theme)}
            data-testid={`theme-${theme}`}
            className={`relative flex items-center gap-4 rounded-2xl border p-3 text-left transition sm:flex-col sm:items-stretch sm:gap-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-strong ${
              selected ? "border-foreground bg-accent/60 shadow-sm" : "border-accent-strong/60 bg-surface/70 hover:bg-accent/40"
            }`}
          >
            <span
              aria-hidden
              className="relative flex h-16 w-24 shrink-0 overflow-hidden rounded-xl border border-foreground/10 sm:h-20 sm:w-full"
              style={
                theme === "system"
                  ? { background: `linear-gradient(135deg, ${PREVIEW.light.page} 50%, ${PREVIEW.dark.page} 50%)` }
                  : { background: p.page }
              }
            >
              <span className="m-2 flex flex-1 flex-col gap-1.5 rounded-lg p-2" style={{ background: theme === "system" ? "transparent" : p.card }}>
                <span className="h-1.5 w-3/4 rounded-full" style={{ background: theme === "system" ? "#8fcf9f" : p.ink, opacity: 0.8 }} />
                <span className="h-1.5 w-1/2 rounded-full" style={{ background: theme === "system" ? "#8fcf9f" : p.ink, opacity: 0.4 }} />
              </span>
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="font-medium">{labels[theme]}</span>
              <span className="text-sm text-muted">{labels[`${theme}Hint`]}</span>
            </span>
            <span
              aria-hidden
              className={`absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-full border text-[11px] transition ${
                selected ? "border-foreground bg-foreground text-background" : "border-accent-strong text-transparent"
              }`}
            >
              ✓
            </span>
          </button>
        );
      })}
    </div>
  );
}
