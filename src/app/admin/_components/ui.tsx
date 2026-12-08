import type { ReactNode } from "react";
import type { BusinessStatus } from "@/lib/admin/data";

// Small building blocks for the super admin console. English only: this is
// an internal tool for the platform owner.

const TZ = "Asia/Kolkata";
const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const num = new Intl.NumberFormat("en-IN");

export const fmtNum = (v: number) => num.format(v);
export const fmtInr = (v: number) => inr.format(v);

export function fmtDate(d: Date | string | null): string {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: TZ }).format(new Date(d));
}

export function fmtDateTime(d: Date | string | null): string {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: TZ }).format(new Date(d));
}

/** "just now", "5 min ago", "3 h ago", "12 d ago", or the date. */
export function fmtAgo(d: Date | string | null, now = Date.now()): string {
  if (!d) return "Never";
  const s = Math.max(0, (now - new Date(d).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 60 * 86_400) return `${Math.floor(s / 86_400)} d ago`;
  return fmtDate(d);
}

export function fmtBytes(b: number): string {
  if (b < 1024) return `${b} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = b / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v < 10 ? 1 : 0)} ${units[i]}`;
}

export function PageHeader({ title, intro, actions }: { title: string; intro?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl sm:text-4xl">{title}</h1>
        {intro && <p className="text-muted">{intro}</p>}
      </div>
      {actions}
    </div>
  );
}

export function Card({ title, hint, children, className = "" }: { title?: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`flex min-w-0 flex-col gap-4 rounded-2xl border border-accent-strong/60 bg-surface/70 p-5 shadow-sm ${className}`}>
      {(title || hint) && (
        <div className="flex flex-col gap-0.5">
          {title && <h2 className="text-xl">{title}</h2>}
          {hint && <p className="text-sm text-muted">{hint}</p>}
        </div>
      )}
      {children}
    </section>
  );
}

/** A headline number with an optional sub-line (e.g. a comparison). */
export function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "good" | "bad" }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-2xl border border-accent-strong/60 bg-surface/70 p-4 shadow-sm">
      <p className="text-sm text-muted">{label}</p>
      <p className="truncate text-2xl font-medium tabular-nums sm:text-3xl">{value}</p>
      {sub && <p className={`text-xs ${tone === "bad" ? "text-red-700" : tone === "good" ? "text-foreground" : "text-muted"}`}>{sub}</p>}
    </div>
  );
}

/** "+12% vs previous 30 days" style comparison. */
export function compare(current: number, previous: number): { text: string; tone?: "good" | "bad" } {
  if (previous === 0) return { text: current > 0 ? "New this period" : "No change" };
  const pct = Math.round(((current - previous) / previous) * 100);
  return { text: `${pct >= 0 ? "▲" : "▼"} ${Math.abs(pct)}% vs previous 30 days`, tone: pct >= 0 ? "good" : "bad" };
}

const STATUS: Record<BusinessStatus, { label: string; className: string; icon: string }> = {
  active: { label: "Active", className: "bg-accent text-foreground", icon: "●" },
  new: { label: "New", className: "bg-sky-100 text-sky-900", icon: "✦" },
  slowing: { label: "Slowing", className: "bg-amber-100 text-amber-900", icon: "▼" },
  inactive: { label: "Inactive", className: "bg-red-50 text-red-700", icon: "○" },
};

export function StatusPill({ status }: { status: BusinessStatus }) {
  const s = STATUS[status];
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${s.className}`}>
      <span aria-hidden>{s.icon}</span>
      {s.label}
    </span>
  );
}

export function Pill({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "warn" | "bad" | "good" }) {
  const cls = {
    neutral: "bg-foreground/5 text-muted",
    good: "bg-accent text-foreground",
    warn: "bg-amber-100 text-amber-900",
    bad: "bg-red-50 text-red-700",
  }[tone];
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${cls}`}>{children}</span>;
}

/** A scrollable data table. Pass header labels and already-rendered rows. */
export function Table({ head, children, empty, numeric = [] }: { head: string[]; children: ReactNode; empty?: string; numeric?: number[] }) {
  const hasRows = Array.isArray(children) ? children.length > 0 : Boolean(children);
  return (
    <div className="-mx-1 overflow-x-auto px-1">
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-foreground/10 text-xs uppercase tracking-wide text-muted">
            {head.map((h, i) => (
              <th key={h} scope="col" className={`whitespace-nowrap px-3 py-2 font-medium ${numeric.includes(i) ? "text-right" : ""}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-foreground/5 [&>tr:hover]:bg-accent/30 [&_td]:px-3 [&_td]:py-2.5 [&_td]:align-top">
          {hasRows ? (
            children
          ) : (
            <tr>
              <td colSpan={head.length} className="py-8 text-center text-muted">
                {empty ?? "Nothing here yet."}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/** GET search form: keeps the query in the URL (?q=). */
export function SearchForm({ placeholder, defaultValue }: { placeholder: string; defaultValue?: string }) {
  return (
    <form role="search" className="flex w-full max-w-md gap-2">
      <input
        type="search"
        name="q"
        defaultValue={defaultValue}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-11 min-w-0 flex-1 rounded-xl border border-accent-strong/60 bg-background/70 px-4 text-sm outline-none focus-visible:border-foreground focus-visible:ring-2 focus-visible:ring-accent-strong/60"
      />
      <button type="submit" className="h-11 shrink-0 rounded-xl bg-foreground px-4 text-sm font-medium text-background transition hover:-translate-y-0.5">
        Search
      </button>
    </form>
  );
}

export function Skeleton() {
  return (
    <div aria-busy className="flex flex-col gap-4">
      <div className="h-10 w-56 animate-pulse rounded-xl bg-foreground/10" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-2xl bg-foreground/5" />
        ))}
      </div>
      <div className="h-72 animate-pulse rounded-2xl bg-foreground/5" />
    </div>
  );
}
