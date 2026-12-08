import { Suspense } from "react";
import Link from "next/link";
import { requireSuperAdminPage } from "@/lib/admin/super-admin";
import { logAdminAction } from "@/lib/admin/audit";
import { listAuditLog } from "@/lib/admin/data";
import { Card, PageHeader, Skeleton, Table, fmtDateTime } from "../_components/ui";

const ACTION_LABELS: Record<string, string> = {
  "overview.view": "Opened overview",
  "businesses.view": "Opened businesses",
  "business.view": "Viewed business",
  "users.view": "Opened users",
  "system.view": "Opened system",
  "audit.view": "Opened audit log",
};

async function Audit() {
  const admin = await requireSuperAdminPage();
  // Read first, so this visit doesn't top its own list.
  const entries = await listAuditLog(200);
  await logAdminAction(admin, "audit.view");

  return (
    <>
      <PageHeader title="Audit log" intro="Every page opened in this console, newest first (last 200)." />
      <Card>
        <Table head={["When", "Admin", "Action", "Business", "Detail", "IP address"]} empty="Nothing logged yet.">
          {entries.map((e) => (
            <tr key={e.id}>
              <td className="whitespace-nowrap">{fmtDateTime(e.createdAt)}</td>
              <td>{e.adminEmail}</td>
              <td>{ACTION_LABELS[e.action] ?? e.action}</td>
              <td>
                {e.targetOrgId ? (
                  <Link href={`/admin/businesses/${e.targetOrgId}`} className="hover:underline">
                    {e.business ?? e.targetOrgId}
                  </Link>
                ) : (
                  "—"
                )}
              </td>
              <td className="text-muted">{e.detail ?? "—"}</td>
              <td className="whitespace-nowrap font-mono text-xs">{e.ipAddress ?? "—"}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}

export default function AuditPage() {
  return (
    <Suspense fallback={<Skeleton />}>
      <Audit />
    </Suspense>
  );
}
