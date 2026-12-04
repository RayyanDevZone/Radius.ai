"use client";

import type { ReactNode } from "react";
import { InlineLoader } from "@/components/loader";
import { Icon, type IconName } from "./section";

// Pieces shared by the step-by-step screens (Generate bill, Dispatch bills):
// big tap targets for phones, a sticky bottom bar with the one next action.

/** "Sharma Store" matches "sharma", "98765 43210" matches "+919876543210". */
const compact = (s: string) => s.toLowerCase().replace(/[\s+\-()]/g, "");
export function matches(haystack: string, query: string) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hay = compact(haystack);
  return tokens.every((t) => hay.includes(compact(t)));
}

export function StepButton({ label, icon, onClick }: { label: string; icon: IconName; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="flex h-14 w-14 items-center justify-center rounded-xl bg-accent/70 text-foreground transition active:scale-95 hover:bg-accent"
    >
      <Icon name={icon} className="h-6 w-6" />
    </button>
  );
}

export function BigSearch({
  value,
  onChange,
  placeholder,
  clearLabel,
  testId,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  clearLabel: string;
  testId: string;
}) {
  return (
    <div className="relative">
      <svg aria-hidden viewBox="0 0 24 24" className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <circle cx="11" cy="11" r="6.5" />
        <path d="M16 16l4 4" />
      </svg>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onChange("")}
        placeholder={placeholder}
        aria-label={placeholder}
        enterKeyHint="search"
        data-testid={testId}
        className="h-14 w-full rounded-2xl border border-accent-strong/80 bg-surface/80 pl-12 pr-12 text-lg shadow-sm outline-none transition placeholder:text-base placeholder:text-muted focus:border-foreground focus:ring-4 focus:ring-accent/70 [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label={clearLabel}
          className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-xl text-muted transition hover:bg-accent/60"
        >
          <Icon name="x" className="h-5 w-5" />
        </button>
      )}
    </div>
  );
}

export function Empty({ text, hint }: { text: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-foreground/20 px-6 py-10 text-center">
      <p className="text-lg font-medium">{text}</p>
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
    </div>
  );
}

/** Sticky footer with the running total and the one next action. Sits above the phone's home bar. */
export function BottomBar({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 -mb-6 mt-2 border-t border-foreground/10 bg-background/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:mx-0 sm:mb-0 sm:rounded-2xl sm:border sm:shadow-[0_-8px_30px_-20px_rgba(31,58,43,0.5)]">
      <div className="flex items-center gap-3">{children}</div>
    </div>
  );
}

export function BigButton({
  children,
  onClick,
  disabled,
  busy,
  testId,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  busy?: boolean;
  testId?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-busy={busy || undefined}
      data-testid={testId}
      className="flex h-14 shrink-0 items-center justify-center gap-2 rounded-full bg-foreground px-7 text-lg font-medium text-background shadow-[0_8px_30px_-10px_rgba(31,58,43,0.5)] transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 aria-busy:cursor-wait"
    >
      {busy && <InlineLoader className="text-xl" />}
      {children}
    </button>
  );
}
