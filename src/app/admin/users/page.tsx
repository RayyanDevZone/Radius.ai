import { Suspense } from "react";
import Link from "next/link";
import { requireSuperAdminPage } from "@/lib/admin/super-admin";
import { logAdminAction } from "@/lib/admin/audit";
import { listUsers } from "@/lib/admin/data";
import { Card, PageHeader, Pill, SearchForm, Skeleton, Stat, Table, fmtAgo, fmtDate, fmtNum } from "../_components/ui";

async function Users({ searchParams }: { searchParams: PageProps<"/admin/users">["searchParams"] }) {
  const admin = await requireSuperAdminPage();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const [users] = await Promise.all([listUsers(q), logAdminAction(admin, "users.view", q ? { detail: `search: ${q}` } : undefined)]);

  const activeWeek = users.filter((u) => u.activeLast7Days).length;
  const neverActive = users.filter((u) => !u.lastActiveAt).length;
  const noBusiness = users.filter((u) => u.role === "No business").length;

  return (
    <>
      <PageHeader title="Users" intro="Everyone with a Radius login: owners, employees, and unfinished sign-ups." actions={<SearchForm placeholder="Name, email, phone or business" defaultValue={q} />} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={q ? "Matching users" : "Users"} value={fmtNum(users.length)} />
        <Stat label="Active in 7 days" value={fmtNum(activeWeek)} />
        <Stat label="Never signed in again" value={fmtNum(neverActive)} />
        <Stat label="No business" value={fmtNum(noBusiness)} sub="Unfinished sign-ups (and you)" />
      </div>

      <Card>
        <Table head={["Name", "Role", "Business", "Phone", "Email", "Joined", "Last active", "Sessions"]} numeric={[7]} empty={q ? `No users match “${q}”.` : "No users yet."}>
          {users.map((u) => (
            <tr key={u.id}>
              <td className="font-medium">
                {u.name}
                {u.banned && (
                  <span className="ml-2">
                    <Pill tone="bad">Banned</Pill>
                  </span>
                )}
              </td>
              <td>
                <Pill tone={u.role === "Owner" ? "good" : u.role === "No business" ? "warn" : "neutral"}>{u.role}</Pill>
              </td>
              <td>
                {u.businessId ? (
                  <Link href={`/admin/businesses/${u.businessId}`} className="hover:underline">
                    {u.business}
                  </Link>
                ) : (
                  "—"
                )}
              </td>
              <td className="whitespace-nowrap">{u.phone ?? "—"}</td>
              <td>{u.email ?? <span className="text-muted">phone login</span>}</td>
              <td className="whitespace-nowrap">{fmtDate(u.joinedAt)}</td>
              <td className="whitespace-nowrap">{fmtAgo(u.lastActiveAt)}</td>
              <td className="text-right tabular-nums">{fmtNum(u.activeSessions)}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}

export default function UsersPage(props: PageProps<"/admin/users">) {
  return (
    <Suspense fallback={<Skeleton />}>
      <Users searchParams={props.searchParams} />
    </Suspense>
  );
}
