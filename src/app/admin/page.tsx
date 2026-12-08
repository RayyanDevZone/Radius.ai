import { Suspense } from "react";
import Link from "next/link";
import { requireSuperAdminPage } from "@/lib/admin/super-admin";
import { logAdminAction } from "@/lib/admin/audit";
import { getOverview, getSystemStatus } from "@/lib/admin/data";
import { BarChart } from "./_components/bar-chart";
import { Card, PageHeader, Pill, Skeleton, Stat, compare, fmtAgo, fmtInr, fmtNum } from "./_components/ui";

async function Overview() {
  const admin = await requireSuperAdminPage();
  const [o, sys] = await Promise.all([getOverview(), getSystemStatus(), logAdminAction(admin, "overview.view")]);
  const signups = compare(o.signups.d30, o.signups.prev30);
  const billed = compare(o.billed.d30, o.billed.prev30);
  const flagged = sys.checks.filter((c) => c.count > 0 && c.label !== "Users with no business");
  const activeShare = o.businesses ? Math.round((o.active.d7 / o.businesses) * 100) : 0;

  return (
    <>
      <PageHeader title="Overview" intro="Everything happening across Radius." />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Businesses" value={fmtNum(o.businesses)} sub={`${fmtNum(o.incompleteSignups)} unfinished sign-ups`} />
        <Stat label="New businesses (30 days)" value={fmtNum(o.signups.d30)} sub={signups.text} tone={signups.tone} />
        <Stat label="Active this week" value={fmtNum(o.active.d7)} sub={`${activeShare}% of businesses created a bill`} />
        <Stat label="Billed (30 days)" value={fmtInr(o.billed.d30)} sub={billed.text} tone={billed.tone} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="New businesses per day" hint="Finished sign-ups, last 30 days (India time)." className="lg:col-span-2">
          <BarChart
            ariaLabel={`New businesses per day for the last 30 days: ${o.signups.d30} in total.`}
            valueLabel="sign-ups"
            points={o.dailySignups.map((d) => ({ label: fmtShortDay(d.date), value: d.count }))}
          />
        </Card>

        <Card title="Sign-ups and activity">
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-sm">
            <Row label="New today" value={fmtNum(o.signups.d1)} />
            <Row label="New in 7 days" value={fmtNum(o.signups.d7)} />
            <Row label="New in 30 days" value={fmtNum(o.signups.d30)} />
            <Divider />
            <Row label="Billed today" value={`${fmtNum(o.active.d1)} businesses`} />
            <Row label="Billed in 7 days" value={`${fmtNum(o.active.d7)} businesses`} />
            <Row label="Billed in 30 days" value={`${fmtNum(o.active.d30)} businesses`} />
            <Divider />
            <Row label="Bills (30 days)" value={fmtNum(o.bills30)} />
            <Row label="Collected (30 days)" value={fmtInr(o.collected30)} />
            <Row label="Billed, all time" value={fmtInr(o.billed.all)} />
          </dl>
        </Card>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Stores" value={fmtNum(o.stores)} />
        <Stat label="Users" value={fmtNum(o.users)} sub={`${fmtNum(o.owners)} owners · ${fmtNum(o.employees)} employees`} />
        <Stat label="Shops (customers)" value={fmtNum(o.shops)} />
        <Stat label="Products" value={fmtNum(o.products)} />
        <Stat label="Vehicles" value={fmtNum(o.vehicles)} />
        <Stat label="Database" value={sys.db.ok ? "Up" : "Down"} sub={sys.db.ok ? `${sys.db.latencyMs} ms response` : sys.db.error} tone={sys.db.ok ? undefined : "bad"} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Latest businesses">
          <ul className="flex flex-col divide-y divide-foreground/5">
            {o.recent.length === 0 && <li className="py-4 text-sm text-muted">No businesses yet.</li>}
            {o.recent.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <Link href={`/admin/businesses/${b.id}`} className="block truncate font-medium hover:underline">
                    {b.name}
                  </Link>
                  <p className="truncate text-sm text-muted">{b.owner ?? "—"}</p>
                </div>
                <span className="shrink-0 text-sm text-muted">{fmtAgo(b.createdAt)}</span>
              </li>
            ))}
          </ul>
          <Link href="/admin/businesses" className="self-start text-sm font-medium underline-offset-4 hover:underline">
            All businesses →
          </Link>
        </Card>

        <Card title="Needs attention" hint="Data checks across all businesses.">
          {flagged.length === 0 ? (
            <p className="text-sm text-muted">✓ All checks passed.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-foreground/5">
              {flagged.map((c) => (
                <li key={c.label} className="flex items-start justify-between gap-3 py-2.5">
                  <div>
                    <p className="font-medium">{c.label}</p>
                    <p className="text-sm text-muted">{c.hint}</p>
                  </div>
                  <Pill tone="warn">⚠ {fmtNum(c.count)}</Pill>
                </li>
              ))}
            </ul>
          )}
          <Link href="/admin/system" className="self-start text-sm font-medium underline-offset-4 hover:underline">
            System status →
          </Link>
        </Card>
      </div>
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-medium tabular-nums">{value}</dd>
    </>
  );
}

const Divider = () => <div className="col-span-2 my-1 border-t border-foreground/10" />;

function fmtShortDay(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
}

export default function AdminHome() {
  return (
    <Suspense fallback={<Skeleton />}>
      <Overview />
    </Suspense>
  );
}
