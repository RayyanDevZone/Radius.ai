import { Suspense } from "react";
import Link from "next/link";
import { requireSuperAdminPage } from "@/lib/admin/super-admin";
import { logAdminAction } from "@/lib/admin/audit";
import { listBusinesses, type BusinessRow, type BusinessStatus } from "@/lib/admin/data";
import { Card, PageHeader, SearchForm, Skeleton, Stat, StatusPill, Table, fmtAgo, fmtDate, fmtInr, fmtNum } from "../_components/ui";

const SORTS = {
  newest: { label: "Newest", by: null },
  billed30: { label: "Most billed (30 days)", by: (b: BusinessRow) => b.billed30 },
  billedAll: { label: "Most billed (all time)", by: (b: BusinessRow) => b.billedAll },
  outstanding: { label: "Most outstanding", by: (b: BusinessRow) => b.outstanding },
} as const;
type SortKey = keyof typeof SORTS;

const SETUP_STEPS: { key: keyof BusinessRow["setup"]; label: string }[] = [
  { key: "store", label: "Store" },
  { key: "product", label: "Product" },
  { key: "shop", label: "Shop" },
  { key: "bill", label: "First bill" },
  { key: "employee", label: "Employee" },
];

async function Businesses({ searchParams }: { searchParams: PageProps<"/admin/businesses">["searchParams"] }) {
  const admin = await requireSuperAdminPage();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const status = typeof sp.status === "string" ? (sp.status as BusinessStatus) : null;
  const sort: SortKey = typeof sp.sort === "string" && sp.sort in SORTS ? (sp.sort as SortKey) : "newest";
  const [all] = await Promise.all([listBusinesses(q), logAdminAction(admin, "businesses.view", q ? { detail: `search: ${q}` } : undefined)]);
  const filtered = status ? all.filter((b) => b.status === status) : all;
  const sortBy = SORTS[sort].by;
  const list = sortBy ? [...filtered].sort((a, b) => sortBy(b) - sortBy(a)) : filtered;
  const totals = list.reduce(
    (t, b) => ({ billed30: t.billed30 + b.billed30, billedAll: t.billedAll + b.billedAll, collectedAll: t.collectedAll + b.collectedAll, outstanding: t.outstanding + b.outstanding }),
    { billed30: 0, billedAll: 0, collectedAll: 0, outstanding: 0 },
  );
  const counts = all.reduce<Record<string, number>>((acc, b) => ((acc[b.status] = (acc[b.status] ?? 0) + 1), acc), {});

  const filters: { value: BusinessStatus | null; label: string }[] = [
    { value: null, label: `All (${all.length})` },
    { value: "active", label: `Active (${counts.active ?? 0})` },
    { value: "new", label: `New (${counts.new ?? 0})` },
    { value: "slowing", label: `Slowing (${counts.slowing ?? 0})` },
    { value: "inactive", label: `Inactive (${counts.inactive ?? 0})` },
  ];
  const href = (s: BusinessStatus | null, so: SortKey = sort) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (s) p.set("status", s);
    if (so !== "newest") p.set("sort", so);
    const str = p.toString();
    return `/admin/businesses${str ? `?${str}` : ""}`;
  };

  return (
    <>
      <PageHeader
        title="Businesses"
        intro="Active = billed in the last 7 days · Slowing = last bill 7–14 days ago · Inactive = no bill for 14+ days."
        actions={<SearchForm placeholder="Name, owner, phone or email" defaultValue={q} />}
      />

      <div className="flex flex-wrap gap-2">
        {filters.map((f) => (
          <Link
            key={f.label}
            href={href(f.value)}
            aria-current={status === f.value ? "page" : undefined}
            className="rounded-full border border-accent-strong/60 px-3 py-1.5 text-sm text-muted transition hover:bg-accent/60 hover:text-foreground aria-[current=page]:border-foreground aria-[current=page]:bg-foreground aria-[current=page]:text-background"
          >
            {f.label}
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted">Sort:</span>
        {(Object.keys(SORTS) as SortKey[]).map((k) => (
          <Link
            key={k}
            href={href(status, k)}
            aria-current={sort === k ? "true" : undefined}
            className="rounded-full px-3 py-1 text-muted transition hover:bg-accent/60 hover:text-foreground aria-[current=true]:bg-accent aria-[current=true]:font-medium aria-[current=true]:text-foreground"
          >
            {SORTS[k].label}
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Billed (30 days)" value={fmtInr(totals.billed30)} />
        <Stat label="Billed (all time)" value={fmtInr(totals.billedAll)} />
        <Stat label="Collected (all time)" value={fmtInr(totals.collectedAll)} />
        <Stat label="Outstanding from shops" value={fmtInr(totals.outstanding)} />
      </div>

      <Card>
        <Table
          head={["Business", "Owner", "Signed up", "Status", "Setup", "Billed (30d)", "Billed (all)", "Collected", "Outstanding", "Bills (30d)", "Stores", "Team", "Products", "Shops", "Last bill", "Last active"]}
          numeric={[5, 6, 7, 8, 9, 10, 11, 12, 13]}
          empty={q ? `No businesses match “${q}”.` : "No businesses yet."}
        >
          {list.map((b) => {
            const done = SETUP_STEPS.filter((s) => b.setup[s.key]).length;
            return (
              <tr key={b.id}>
                <td>
                  <Link href={`/admin/businesses/${b.id}`} className="font-medium hover:underline">
                    {b.name}
                  </Link>
                  <p className="text-xs text-muted">{b.phone ?? "—"}</p>
                </td>
                <td>
                  <p>{b.ownerName ?? "—"}</p>
                  <p className="text-xs text-muted">{b.ownerEmail ?? ""}</p>
                </td>
                <td className="whitespace-nowrap">{fmtDate(b.createdAt)}</td>
                <td>
                  <StatusPill status={b.status} />
                </td>
                <td>
                  <span
                    className="whitespace-nowrap tabular-nums"
                    title={SETUP_STEPS.map((s) => `${b.setup[s.key] ? "✓" : "✗"} ${s.label}`).join("\n")}
                  >
                    {done}/{SETUP_STEPS.length}
                  </span>
                  <p className="text-xs text-muted">
                    {done === SETUP_STEPS.length ? "Complete" : `Next: ${SETUP_STEPS.find((s) => !b.setup[s.key])?.label}`}
                  </p>
                </td>
                <td className="whitespace-nowrap text-right font-medium tabular-nums">{fmtInr(b.billed30)}</td>
                <td className="whitespace-nowrap text-right tabular-nums">{fmtInr(b.billedAll)}</td>
                <td className="whitespace-nowrap text-right tabular-nums">{fmtInr(b.collectedAll)}</td>
                <td className="whitespace-nowrap text-right tabular-nums">{fmtInr(b.outstanding)}</td>
                <td className="text-right tabular-nums">{fmtNum(b.bills30)}</td>
                <td className="text-right tabular-nums">{fmtNum(b.stores)}</td>
                <td className="text-right tabular-nums">{fmtNum(b.employees + 1)}</td>
                <td className="text-right tabular-nums">{fmtNum(b.products)}</td>
                <td className="text-right tabular-nums">{fmtNum(b.shops)}</td>
                <td className="whitespace-nowrap">{fmtAgo(b.lastBillAt)}</td>
                <td className="whitespace-nowrap">{fmtAgo(b.lastActiveAt)}</td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </>
  );
}

export default function BusinessesPage(props: PageProps<"/admin/businesses">) {
  return (
    <Suspense fallback={<Skeleton />}>
      <Businesses searchParams={props.searchParams} />
    </Suspense>
  );
}
