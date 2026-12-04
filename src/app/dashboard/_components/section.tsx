import type { ReactNode } from "react";
import { AddButton } from "./add-button";

/**
 * Shared header for list pages (Stores, Products, Shops):
 *   Title  [count]                                  [import] [+]
 * The Add button is shown to owners only.
 */
export function SectionHeader({
  id,
  title,
  count,
  countLabel,
  addLabel,
  comingSoon,
  canAdd,
  addAction,
  importAction,
}: {
  id: string;
  title: string;
  count: number;
  countLabel: { one: string; other: string };
  addLabel: string;
  comingSoon: string;
  canAdd: boolean;
  /** Real add flow (e.g. a dialog trigger). Without it, the button shows "Coming soon". */
  addAction?: ReactNode;
  /** CSV / XLSX import trigger (ImportDialog), shown left of the + button. */
  importAction?: ReactNode;
}) {
  return (
    // The buttons stay on the right; on a narrow phone the count drops under the title instead.
    <div className="flex items-center justify-between gap-3">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 id={id} className="text-3xl leading-tight sm:text-4xl">
          {title}
        </h1>
        <span className="whitespace-nowrap rounded-full bg-accent/60 px-3 py-1 text-sm text-muted" data-testid="section-count">
          {count} {count === 1 ? countLabel.one : countLabel.other}
        </span>
      </div>
      {canAdd && (
        <div className="flex shrink-0 items-center gap-2">
          {importAction}
          {addAction ?? <AddButton label={addLabel} comingSoon={comingSoon} />}
        </div>
      )}
    </div>
  );
}

/** Centered empty state with an icon. */
export function EmptyState({ title, hint, icon }: { title: string; hint?: string; icon: ReactNode }) {
  return (
    <div
      data-testid="empty-state"
      className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-foreground/20 px-5 py-12 text-center sm:px-6 sm:py-16"
    >
      <span aria-hidden className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/60 text-brand">
        {icon}
      </span>
      <p className="text-lg font-medium">{title}</p>
      {hint && <p className="max-w-sm text-sm text-muted">{hint}</p>}
    </div>
  );
}

/** Line icons shared by the drawer menu and the pages. */
export function Icon({ name, className = "h-5 w-5" }: { name: IconName; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={`${className} shrink-0`} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
      {ICONS[name]}
    </svg>
  );
}

export type IconName =
  | "grid"
  | "box"
  | "shop"
  | "truck"
  | "users"
  | "store"
  | "settings"
  | "route"
  | "wallet"
  | "layers"
  | "check"
  | "alert"
  | "phone"
  | "trend"
  | "receipt"
  | "plus"
  | "minus"
  | "arrowLeft"
  | "arrowRight"
  | "cash"
  | "qr"
  | "clock"
  | "swap"
  | "printer"
  | "x";

const ICONS: Record<IconName, ReactNode> = {
  grid: (
    <>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </>
  ),
  box: <path d="M4 8l8-4 8 4v8l-8 4-8-4V8zm0 0l8 4 8-4M12 12v8" />,
  // A delivery: from a pin, along a route, to a shop.
  route: (
    <>
      <circle cx="6" cy="6" r="2.5" />
      <path d="M6 8.5v3a3 3 0 003 3h6a3 3 0 013 3v.5" />
      <path d="M15.5 19.5L18 17l2.5 2.5" />
    </>
  ),
  wallet: (
    <>
      <path d="M4 7.5A2.5 2.5 0 016.5 5H18v3" />
      <path d="M4 7.5V17a2 2 0 002 2h14V8H6.5A2.5 2.5 0 014 7.5z" />
      <circle cx="16" cy="13.5" r="1.2" />
    </>
  ),
  layers: <path d="M12 4l8 4-8 4-8-4 8-4zM4 12l8 4 8-4M4 16l8 4 8-4" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  alert: <path d="M12 4l9 16H3L12 4zM12 10v4M12 17h.01" />,
  phone: <path d="M6.5 4h3l1.5 4-2 1.5a10 10 0 005.5 5.5l1.5-2 4 1.5v3a2 2 0 01-2 2A16 16 0 014.5 6a2 2 0 012-2z" />,
  trend: <path d="M4 17l5-5 4 4 7-8M15 8h5v5" />,
  receipt: <path d="M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21V3zM9 8h6M9 12h6M9 16h3" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  arrowLeft: <path d="M19 12H5M11 6l-6 6 6 6" />,
  arrowRight: <path d="M5 12h14M13 6l6 6-6 6" />,
  cash: (
    <>
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <circle cx="12" cy="12" r="2.5" />
      <path d="M6.5 9.5v.01M17.5 14.5v.01" />
    </>
  ),
  qr: <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2M14 18h2v2M18 18h2v2" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v4l2.5 2.5" />
    </>
  ),
  // Out and back: dispatch bills.
  swap: <path d="M4 8h14m-4-4l4 4-4 4M20 16H6m4-4l-4 4 4 4" />,
  printer: (
    <>
      <path d="M7 9V4h10v5" />
      <rect x="4" y="9" width="16" height="7" rx="1.5" />
      <path d="M7 14h10v6H7z" />
    </>
  ),
  x: <path d="M6 6l12 12M18 6L6 18" />,
  shop: <path d="M4 10l1.5-5h13L20 10M4 10v9h16v-9M4 10h16M9 19v-5h6v5" />,
  store: <path d="M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6" />,
  truck: (
    <>
      <path d="M3 7h11v9H3zM14 10h4l3 3v3h-7" />
      <circle cx="7" cy="17.5" r="1.5" />
      <circle cx="17" cy="17.5" r="1.5" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 19c.8-3 3.2-4.5 6-4.5s5.2 1.5 6 4.5M16 5a3 3 0 010 6M18 14.5c1.6.6 2.6 2 3 4.5" />
    </>
  ),
};
