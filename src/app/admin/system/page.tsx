import { Suspense } from "react";
import { requireSuperAdminPage } from "@/lib/admin/super-admin";
import { logAdminAction } from "@/lib/admin/audit";
import { getSystemStatus } from "@/lib/admin/data";
import journal from "../../../../drizzle/meta/_journal.json";
import { Card, PageHeader, Pill, Skeleton, Stat, Table, fmtBytes, fmtDateTime, fmtNum } from "../_components/ui";

async function System() {
  const admin = await requireSuperAdminPage();
  const [s] = await Promise.all([getSystemStatus(), logAdminAction(admin, "system.view")]);
  const totalConnections = s.connections.byState.reduce((n, c) => n + c.count, 0);
  const expected = journal.entries.length;
  const migrationsOk = s.migrations.applied >= expected;

  return (
    <>
      <PageHeader title="System" intro="Database health, storage, migrations and data checks." />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Database" value={s.db.ok ? "✓ Up" : "✕ Down"} sub={s.db.ok ? `${s.db.latencyMs} ms to respond` : s.db.error} tone={s.db.ok ? undefined : "bad"} />
        <Stat label="Database size" value={fmtBytes(s.db.sizeBytes)} />
        <Stat label="Connections" value={`${fmtNum(totalConnections)} / ${fmtNum(s.connections.max)}`} sub="Open on the database server" />
        <Stat
          label="Migrations"
          value={`${s.migrations.applied} / ${expected}`}
          sub={migrationsOk ? "Up to date" : `${expected - s.migrations.applied} not applied`}
          tone={migrationsOk ? undefined : "bad"}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Server">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <Item label="Postgres" value={s.db.version || "—"} />
            <Item label="Server time" value={fmtDateTime(s.db.serverTime)} />
            <Item label="Last migration" value={fmtDateTime(s.migrations.lastAppliedAt)} />
            <Item label="Neon branch" value={process.env.NEON_BRANCH || "—"} />
            <Item label="Environment" value={process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "—"} />
            <Item label="Region" value={process.env.VERCEL_REGION || "—"} />
            <Item label="Commit" value={process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || "—"} />
            <Item
              label="App pool"
              value={`${s.pool.total} open · ${s.pool.idle} idle · ${s.pool.waiting} waiting (max ${s.pool.max}, this server instance)`}
            />
          </dl>
        </Card>

        <Card title="Connections by state">
          <Table head={["State", "Connections"]} numeric={[1]}>
            {s.connections.byState.map((c) => (
              <tr key={c.state}>
                <td>{c.state}</td>
                <td className="text-right tabular-nums">{fmtNum(c.count)}</td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>

      <Card title="Data checks" hint="Problems that usually mean a bug or a stuck record.">
        <Table head={["Check", "What it means", "Count"]} numeric={[2]}>
          {s.checks.map((c) => (
            <tr key={c.label}>
              <td className="font-medium">{c.label}</td>
              <td className="text-muted">{c.hint}</td>
              <td className="text-right">{c.count === 0 ? <Pill tone="good">✓ 0</Pill> : <Pill tone="warn">⚠ {fmtNum(c.count)}</Pill>}</td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title="Tables" hint="Row counts are Postgres estimates; size includes indexes.">
        <Table head={["Table", "Rows", "Size"]} numeric={[1, 2]}>
          {s.tables.map((t) => (
            <tr key={`${t.schema}.${t.name}`}>
              <td>
                <span className="text-muted">{t.schema}.</span>
                {t.name}
              </td>
              <td className="text-right tabular-nums">{fmtNum(t.rows)}</td>
              <td className="text-right tabular-nums">{fmtBytes(t.bytes)}</td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title="Slowest queries">
        {s.slowQueries.available ? (
          <Table head={["Query", "Calls", "Avg (ms)", "Total (ms)"]} numeric={[1, 2, 3]}>
            {s.slowQueries.list.map((q, i) => (
              <tr key={i}>
                <td className="max-w-xl truncate font-mono text-xs" title={q.query}>
                  {q.query}
                </td>
                <td className="text-right tabular-nums">{fmtNum(q.calls)}</td>
                <td className="text-right tabular-nums">{q.meanMs.toFixed(1)}</td>
                <td className="text-right tabular-nums">{fmtNum(Math.round(q.totalMs))}</td>
              </tr>
            ))}
          </Table>
        ) : (
          <p className="text-sm text-muted">
            Not available: the <code className="font-mono">pg_stat_statements</code> extension isn&apos;t enabled on this database. Run{" "}
            <code className="font-mono">create extension pg_stat_statements;</code> on Neon to see the slowest queries here.
          </p>
        )}
      </Card>
    </>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words">{value}</dd>
    </>
  );
}

export default function SystemPage() {
  return (
    <Suspense fallback={<Skeleton />}>
      <System />
    </Suspense>
  );
}
