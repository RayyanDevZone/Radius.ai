import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSuperAdminPage } from "@/lib/admin/super-admin";
import { logAdminAction } from "@/lib/admin/audit";
import { getBusinessDetail } from "@/lib/admin/data";
import { BarChart } from "../../_components/bar-chart";
import { Card, PageHeader, Pill, Skeleton, Stat, StatusPill, Table, fmtAgo, fmtDate, fmtDateTime, fmtInr, fmtNum } from "../../_components/ui";

async function Business({ params }: { params: PageProps<"/admin/businesses/[id]">["params"] }) {
  const admin = await requireSuperAdminPage();
  const { id } = await params;
  const d = await getBusinessDetail(id);
  if (!d) notFound();
  await logAdminAction(admin, "business.view", { orgId: id, detail: d.business.name });
  const b = d.business;

  return (
    <>
      <Link href="/admin/businesses" className="self-start text-sm text-muted hover:text-foreground">
        ← All businesses
      </Link>
      <PageHeader
        title={b.name}
        intro={`Signed up ${fmtDate(b.createdAt)} · last bill ${fmtAgo(b.lastBillAt)} · last active ${fmtAgo(b.lastActiveAt)}`}
        actions={<StatusPill status={b.status} />}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Billed (all time)" value={fmtInr(d.totals.billedAll)} sub={`${fmtNum(d.totals.bills)} bills`} />
        <Stat label="Collected" value={fmtInr(d.totals.collectedAll)} sub={`${fmtNum(d.totals.payments)} payments`} />
        <Stat label="Outstanding from shops" value={fmtInr(d.totals.outstanding)} sub={`incl. ${fmtInr(d.totals.opening)} opening balances`} />
        <Stat label="Bills (30 days)" value={fmtNum(b.bills30)} sub={`${fmtNum(d.totals.dispatches)} dispatch trips all time`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Business details">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <Detail label="Owner" value={b.ownerName} />
            <Detail label="Owner email" value={b.ownerEmail} />
            <Detail label="Business phone" value={b.phone} />
            <Detail label="WhatsApp" value={d.profile.whatsapp} />
            <Detail label="Telegram" value={d.profile.telegram} />
            <Detail label="Contact email" value={d.profile.contactEmail} />
            <Detail label="Address" value={d.profile.address} />
            <Detail label="Slug" value={d.profile.slug} />
            <Detail label="Business ID" value={b.id} />
          </dl>
        </Card>

        <Card title="Bills per week" hint="Last 12 weeks, by the day each bill was created." className="lg:col-span-2">
          <BarChart
            ariaLabel={`Bills per week for ${b.name}, last 12 weeks.`}
            valueLabel="bills"
            points={d.weekly.map((w) => ({ label: `Week of ${fmtDate(w.week)}`, value: w.bills, display: `${w.bills} (${fmtInr(w.total)})` }))}
          />
        </Card>
      </div>

      <Card title="Features used">
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {d.features.map((f) => (
            <li key={f.label} className="flex items-center justify-between gap-3 rounded-xl border border-foreground/10 px-3 py-2 text-sm">
              <span>
                <span aria-hidden className="mr-1.5">{f.used ? "✓" : "○"}</span>
                {f.label}
              </span>
              <Pill tone={f.used ? "good" : "neutral"}>{f.detail}</Pill>
            </li>
          ))}
        </ul>
      </Card>

      <Card title={`Stores (${d.stores.length})`}>
        <Table head={["Store", "Firm no.", "Products", "Shops", "Vehicles", "Employees", "Bills (30d)", "Added"]} numeric={[2, 3, 4, 5, 6]} empty="No stores yet.">
          {d.stores.map((s) => (
            <tr key={s.id}>
              <td>
                <p className="font-medium">{s.name}</p>
                <p className="text-xs text-muted">{s.address ?? ""}</p>
              </td>
              <td>{s.firmNumber ?? "—"}</td>
              <td className="text-right tabular-nums">{fmtNum(s.products)}</td>
              <td className="text-right tabular-nums">{fmtNum(s.shops)}</td>
              <td className="text-right tabular-nums">{fmtNum(s.vehicles)}</td>
              <td className="text-right tabular-nums">{fmtNum(s.employees)}</td>
              <td className="text-right tabular-nums">{fmtNum(s.bills30)}</td>
              <td className="whitespace-nowrap">{fmtDate(s.createdAt)}</td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title={`Team (${d.team.length})`}>
        <Table head={["Name", "Role", "Phone", "Email", "Designation", "Store", "Joined", "Last active"]}>
          {d.team.map((t) => (
            <tr key={t.userId}>
              <td className="font-medium">{t.name}</td>
              <td>
                <Pill tone={t.role === "Owner" ? "good" : "neutral"}>{t.role}</Pill>
              </td>
              <td className="whitespace-nowrap">{t.phone ?? "—"}</td>
              <td>{t.email ?? "—"}</td>
              <td>{t.designation ?? "—"}</td>
              <td>{t.store ?? "—"}</td>
              <td className="whitespace-nowrap">{fmtDate(t.joinedAt)}</td>
              <td className="whitespace-nowrap">{fmtAgo(t.lastActiveAt)}</td>
            </tr>
          ))}
        </Table>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Latest bills">
          <Table head={["#", "Shop", "Store", "Status", "Total", "Created"]} numeric={[0, 4]} empty="No bills yet.">
            {d.recentBills.map((r) => (
              <tr key={r.number}>
                <td className="text-right tabular-nums">{r.number}</td>
                <td>{r.shop}</td>
                <td>{r.store}</td>
                <td>
                  <Pill tone={r.status === "delivered" ? "good" : r.status === "cancelled" ? "bad" : "neutral"}>{r.status.replace(/_/g, " ")}</Pill>
                </td>
                <td className="text-right tabular-nums">{fmtInr(r.total)}</td>
                <td className="whitespace-nowrap">{fmtDateTime(r.createdAt)}</td>
              </tr>
            ))}
          </Table>
        </Card>
        <Card title="Latest payments">
          <Table head={["Date", "Shop", "Store", "Method", "Amount"]} numeric={[4]} empty="No payments yet.">
            {d.recentPayments.map((p, i) => (
              <tr key={`${p.receivedOn}-${i}`}>
                <td className="whitespace-nowrap">{fmtDate(p.receivedOn)}</td>
                <td>{p.shop}</td>
                <td>{p.store}</td>
                <td className="uppercase">{p.method}</td>
                <td className="text-right tabular-nums">{fmtInr(p.amount)}</td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>
    </>
  );
}

function Detail({ label, value }: { label: string; value: string | null }) {
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words">{value || "—"}</dd>
    </>
  );
}

export default function BusinessPage(props: PageProps<"/admin/businesses/[id]">) {
  return (
    <Suspense fallback={<Skeleton />}>
      <Business params={props.params} />
    </Suspense>
  );
}
