import "server-only";
import { pool } from "@/lib/db";
import { EMPLOYEE_EMAIL_DOMAIN } from "@/lib/employees";
import { requireSuperAdmin } from "./super-admin";

/**
 * Read-only queries for the super admin console (/admin). Unlike the rest of
 * the app these read ACROSS businesses, so every function re-checks
 * requireSuperAdmin() itself instead of trusting the page that called it.
 *
 * A "business" is an organization with an organization_profile row (sign-up
 * finished; see src/lib/business-setup.ts). Activity means bills created.
 * Days are India time, like the rest of the app.
 */

const IST = `'Asia/Kolkata'`;
const PLACEHOLDER_EMAIL = `'%@${EMPLOYEE_EMAIL_DOMAIN}'`;

async function rows<T>(text: string, values: unknown[] = []): Promise<T[]> {
  return (await pool.query(text, values)).rows as T[];
}

const n = (v: unknown) => Number(v ?? 0);

/* ------------------------------ Overview ------------------------------ */

export type Overview = {
  businesses: number;
  incompleteSignups: number;
  stores: number;
  users: number;
  owners: number;
  employees: number;
  shops: number;
  products: number;
  vehicles: number;
  signups: { d1: number; d7: number; d30: number; prev30: number };
  active: { d1: number; d7: number; d30: number };
  billed: { d30: number; prev30: number; all: number };
  collected30: number;
  bills30: number;
  dailySignups: { date: string; count: number }[];
  recent: { id: string; name: string; owner: string | null; createdAt: Date }[];
};

export async function getOverview(): Promise<Overview> {
  await requireSuperAdmin();
  const [[c], [act], [money], daily, recent] = await Promise.all([
    rows<Record<string, string>>(`
      select
        (select count(*) from neon_auth.organization o join organization_profile p on p.organization_id = o.id) businesses,
        (select count(*) from neon_auth.organization o left join organization_profile p on p.organization_id = o.id where p.organization_id is null) incomplete,
        (select count(*) from stores) stores,
        (select count(*) from neon_auth."user") users,
        (select count(distinct "userId") from neon_auth.member where role = 'owner') owners,
        (select count(distinct "userId") from neon_auth.member where role <> 'owner') employees,
        (select count(*) from shops) shops,
        (select count(*) from products) products,
        (select count(*) from vehicles) vehicles,
        (select count(*) from neon_auth.organization o join organization_profile p on p.organization_id = o.id where o."createdAt" > now() - interval '1 day') s1,
        (select count(*) from neon_auth.organization o join organization_profile p on p.organization_id = o.id where o."createdAt" > now() - interval '7 days') s7,
        (select count(*) from neon_auth.organization o join organization_profile p on p.organization_id = o.id where o."createdAt" > now() - interval '30 days') s30,
        (select count(*) from neon_auth.organization o join organization_profile p on p.organization_id = o.id
           where o."createdAt" <= now() - interval '30 days' and o."createdAt" > now() - interval '60 days') sp30`),
    rows<Record<string, string>>(`
      select
        count(distinct organization_id) filter (where created_at > now() - interval '1 day') d1,
        count(distinct organization_id) filter (where created_at > now() - interval '7 days') d7,
        count(distinct organization_id) filter (where created_at > now() - interval '30 days') d30,
        count(*) filter (where created_at > now() - interval '30 days') bills30
      from deliveries`),
    rows<Record<string, string>>(`
      select
        (select coalesce(sum(total), 0) from deliveries where status = 'delivered' and delivered_at > now() - interval '30 days') b30,
        (select coalesce(sum(total), 0) from deliveries where status = 'delivered'
           and delivered_at <= now() - interval '30 days' and delivered_at > now() - interval '60 days') bp30,
        (select coalesce(sum(total), 0) from deliveries where status = 'delivered') ball,
        (select coalesce(sum(amount), 0) from payments where created_at > now() - interval '30 days') c30`),
    rows<{ date: string; count: string }>(`
      select to_char(d, 'YYYY-MM-DD') date, count(o.id) count
      from generate_series((now() at time zone ${IST})::date - 29, (now() at time zone ${IST})::date, interval '1 day') d
      left join (neon_auth.organization o join organization_profile p on p.organization_id = o.id)
        on (o."createdAt" at time zone ${IST})::date = d::date
      group by d order by d`),
    rows<{ id: string; name: string; owner: string | null; createdAt: Date }>(`
      select o.id, o.name, (select u.name from neon_auth.member m join neon_auth."user" u on u.id = m."userId"
                            where m."organizationId" = o.id and m.role = 'owner' order by m."createdAt" limit 1) owner,
             o."createdAt" "createdAt"
      from neon_auth.organization o join organization_profile p on p.organization_id = o.id
      order by o."createdAt" desc limit 8`),
  ]);

  return {
    businesses: n(c.businesses),
    incompleteSignups: n(c.incomplete),
    stores: n(c.stores),
    users: n(c.users),
    owners: n(c.owners),
    employees: n(c.employees),
    shops: n(c.shops),
    products: n(c.products),
    vehicles: n(c.vehicles),
    signups: { d1: n(c.s1), d7: n(c.s7), d30: n(c.s30), prev30: n(c.sp30) },
    active: { d1: n(act.d1), d7: n(act.d7), d30: n(act.d30) },
    billed: { d30: n(money.b30), prev30: n(money.bp30), all: n(money.ball) },
    collected30: n(money.c30),
    bills30: n(act.bills30),
    dailySignups: daily.map((d) => ({ date: d.date, count: n(d.count) })),
    recent,
  };
}

/* ----------------------------- Businesses ----------------------------- */

export type BusinessStatus = "new" | "active" | "slowing" | "inactive";

export type BusinessRow = {
  id: string;
  name: string;
  createdAt: Date;
  ownerName: string | null;
  ownerEmail: string | null;
  phone: string | null;
  stores: number;
  employees: number;
  products: number;
  shops: number;
  vehicles: number;
  bills30: number;
  /** Delivered bills (₹), last 30 days and all time. */
  billed30: number;
  billedAll: number;
  /** Payments received from shops (₹), all time. */
  collectedAll: number;
  /** What shops still owe: opening balances + delivered bills − payments. */
  outstanding: number;
  lastBillAt: Date | null;
  lastActiveAt: Date | null;
  setup: { store: boolean; product: boolean; shop: boolean; bill: boolean; employee: boolean };
  status: BusinessStatus;
};

/** Every business, newest first, optionally filtered by name / owner / phone / email. */
export async function listBusinesses(query?: string, onlyOrgId?: string): Promise<BusinessRow[]> {
  await requireSuperAdmin();
  const q = query?.trim() ? `%${query.trim().replace(/[\\%_]/g, (m) => `\\${m}`)}%` : null;
  const list = await rows<Record<string, unknown>>(
    `
    with owner as (
      select distinct on (m."organizationId") m."organizationId" org_id, u.name, u.email
      from neon_auth.member m join neon_auth."user" u on u.id = m."userId"
      where m.role = 'owner' order by m."organizationId", m."createdAt"
    )
    select o.id, o.name, o."createdAt" "createdAt", ow.name "ownerName", ow.email "ownerEmail", p.business_phone phone,
      (select count(*) from stores where organization_id = o.id) stores,
      (select count(*) from neon_auth.member where "organizationId" = o.id and role <> 'owner') employees,
      (select count(*) from products where organization_id = o.id) products,
      (select count(*) from shops where organization_id = o.id) shops,
      (select count(*) from vehicles where organization_id = o.id) vehicles,
      (select count(*) from deliveries where organization_id = o.id and created_at > now() - interval '30 days') bills30,
      (select coalesce(sum(total), 0) from deliveries where organization_id = o.id and status = 'delivered'
         and delivered_at > now() - interval '30 days') billed30,
      (select coalesce(sum(total), 0) from deliveries where organization_id = o.id and status = 'delivered') "billedAll",
      (select coalesce(sum(amount), 0) from payments where organization_id = o.id) "collectedAll",
      (select coalesce(sum(opening_balance), 0) from shops where organization_id = o.id) opening,
      (select max(created_at) from deliveries where organization_id = o.id) "lastBillAt",
      (select max(greatest(s."updatedAt", s."createdAt")) from neon_auth.session s
         join neon_auth.member m on m."userId" = s."userId" where m."organizationId" = o.id) "lastActiveAt"
    from neon_auth.organization o
    join organization_profile p on p.organization_id = o.id
    left join owner ow on ow.org_id = o.id
    where ($1::text is null or o.name ilike $1 or ow.name ilike $1 or ow.email ilike $1 or p.business_phone ilike $1)
      and ($2::uuid is null or o.id = $2::uuid)
    order by o."createdAt" desc`,
    [q, onlyOrgId ?? null],
  );

  return list.map((r) => {
    const createdAt = r.createdAt as Date;
    const lastBillAt = (r.lastBillAt as Date | null) ?? null;
    const row: Omit<BusinessRow, "status"> = {
      id: r.id as string,
      name: r.name as string,
      createdAt,
      ownerName: (r.ownerName as string | null) ?? null,
      ownerEmail: (r.ownerEmail as string | null) ?? null,
      phone: (r.phone as string | null) ?? null,
      stores: n(r.stores),
      employees: n(r.employees),
      products: n(r.products),
      shops: n(r.shops),
      vehicles: n(r.vehicles),
      bills30: n(r.bills30),
      billed30: n(r.billed30),
      billedAll: n(r.billedAll),
      collectedAll: n(r.collectedAll),
      outstanding: n(r.opening) + n(r.billedAll) - n(r.collectedAll),
      lastBillAt,
      lastActiveAt: (r.lastActiveAt as Date | null) ?? null,
      setup: {
        store: n(r.stores) > 0,
        product: n(r.products) > 0,
        shop: n(r.shops) > 0,
        bill: lastBillAt !== null,
        employee: n(r.employees) > 0,
      },
    };
    return { ...row, status: businessStatus(createdAt, lastBillAt) };
  });
}

const DAY = 86_400_000;

/**
 * new:      signed up in the last 7 days and hasn't billed for a week
 * active:   created a bill in the last 7 days
 * slowing:  last bill 7–14 days ago
 * inactive: no bill for 14+ days (or never, after the first week)
 */
export function businessStatus(createdAt: Date, lastBillAt: Date | null, now = Date.now()): BusinessStatus {
  const sinceBill = lastBillAt ? now - lastBillAt.getTime() : Infinity;
  if (sinceBill <= 7 * DAY) return "active";
  if (now - createdAt.getTime() <= 7 * DAY) return "new";
  if (sinceBill <= 14 * DAY) return "slowing";
  return "inactive";
}

/* -------------------------- Business detail --------------------------- */

export type BusinessDetail = {
  business: BusinessRow;
  profile: { whatsapp: string | null; telegram: string | null; contactEmail: string | null; address: string | null; hasPaymentQr: boolean; slug: string };
  totals: { billedAll: number; collectedAll: number; opening: number; outstanding: number; bills: number; payments: number; dispatches: number };
  stores: { id: string; name: string; address: string | null; firmNumber: string | null; products: number; shops: number; vehicles: number; employees: number; bills30: number; createdAt: Date }[];
  team: { userId: string; name: string; email: string | null; phone: string | null; role: string; designation: string | null; store: string | null; joinedAt: Date; lastActiveAt: Date | null }[];
  weekly: { week: string; bills: number; total: number }[];
  recentBills: { number: number; store: string; shop: string; status: string; total: number; createdAt: Date }[];
  recentPayments: { receivedOn: string; store: string; shop: string; amount: number; method: string }[];
  features: { label: string; used: boolean; detail: string }[];
};

export async function getBusinessDetail(orgId: string): Promise<BusinessDetail | null> {
  await requireSuperAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(orgId)) return null;
  const [[profile], [business]] = await Promise.all([
    rows<Record<string, unknown>>(
      `select o.slug, p.whatsapp_number, p.telegram_chat_id, p.contact_email, p.address, p.payment_qr is not null has_qr
       from neon_auth.organization o join organization_profile p on p.organization_id = o.id where o.id = $1`,
      [orgId],
    ),
    listBusinesses(undefined, orgId),
  ]);
  if (!profile || !business) return null;

  const [[totals], stores, team, weekly, recentBills, recentPayments, [features]] = await Promise.all([
    rows<Record<string, string>>(
      `select
         (select coalesce(sum(total), 0) from deliveries where organization_id = $1 and status = 'delivered') billed,
         (select coalesce(sum(amount), 0) from payments where organization_id = $1) collected,
         (select coalesce(sum(opening_balance), 0) from shops where organization_id = $1) opening,
         (select count(*) from deliveries where organization_id = $1) bills,
         (select count(*) from payments where organization_id = $1) payments,
         (select count(*) from dispatches where organization_id = $1) dispatches`,
      [orgId],
    ),
    rows<Record<string, unknown>>(
      `select s.id, s.name, s.address, s.firm_number "firmNumber", s.created_at "createdAt",
         (select count(*) from products where store_id = s.id) products,
         (select count(*) from shops where store_id = s.id) shops,
         (select count(*) from vehicles where store_id = s.id) vehicles,
         (select count(*) from employee_profile where store_id = s.id) employees,
         (select count(*) from deliveries where store_id = s.id and created_at > now() - interval '30 days') bills30
       from stores s where s.organization_id = $1 order by s.created_at`,
      [orgId],
    ),
    rows<Record<string, unknown>>(
      `select u.id "userId", u.name, case when u.email like ${PLACEHOLDER_EMAIL} then null else u.email end email,
         case when m.role = 'owner' then p.business_phone else ep.phone end phone,
         m.role, ep.designation, s.name store, m."createdAt" "joinedAt",
         (select max(greatest(x."updatedAt", x."createdAt")) from neon_auth.session x where x."userId" = u.id) "lastActiveAt"
       from neon_auth.member m
       join neon_auth."user" u on u.id = m."userId"
       left join organization_profile p on p.organization_id = m."organizationId"
       left join employee_profile ep on ep.user_id = u.id and ep.organization_id = m."organizationId"
       left join stores s on s.id = ep.store_id
       where m."organizationId" = $1
       order by (m.role = 'owner') desc, lower(u.name)`,
      [orgId],
    ),
    rows<Record<string, string>>(
      `select to_char(w, 'YYYY-MM-DD') week, count(d.id) bills, coalesce(sum(d.total), 0) total
       from generate_series(date_trunc('week', (now() at time zone ${IST})::date) - interval '11 weeks',
                            date_trunc('week', (now() at time zone ${IST})::date), interval '1 week') w
       left join deliveries d on d.organization_id = $1
         and date_trunc('week', (d.created_at at time zone ${IST})::date) = w
       group by w order by w`,
      [orgId],
    ),
    rows<Record<string, unknown>>(
      `select d.number, s.name store, sh.firm_name shop, d.status, d.total, d.created_at "createdAt"
       from deliveries d join stores s on s.id = d.store_id join shops sh on sh.id = d.shop_id
       where d.organization_id = $1 order by d.created_at desc limit 10`,
      [orgId],
    ),
    rows<Record<string, unknown>>(
      `select to_char(p.received_on, 'YYYY-MM-DD') "receivedOn", s.name store, sh.firm_name shop, p.amount, p.method
       from payments p join stores s on s.id = p.store_id join shops sh on sh.id = p.shop_id
       where p.organization_id = $1 order by p.received_on desc, p.created_at desc limit 10`,
      [orgId],
    ),
    rows<Record<string, string>>(
      `select
         (select count(*) from stock where organization_id = $1) stock_rows,
         (select count(*) from dispatches where organization_id = $1) dispatches,
         (select count(*) from deliveries where organization_id = $1 and vehicle_id is not null) bills_with_vehicle,
         (select count(*) from deliveries where organization_id = $1 and assigned_to is not null) assigned_bills,
         (select count(*) from payments where organization_id = $1 and method = 'upi') upi_payments,
         (select count(*) from stores where organization_id = $1 and opens_at is not null) stores_with_hours`,
      [orgId],
    ),
  ]);

  const billedAll = n(totals.billed);
  const collectedAll = n(totals.collected);
  const opening = n(totals.opening);

  return {
    business,
    profile: {
      slug: profile.slug as string,
      whatsapp: (profile.whatsapp_number as string | null) ?? null,
      telegram: (profile.telegram_chat_id as string | null) ?? null,
      contactEmail: (profile.contact_email as string | null) ?? null,
      address: (profile.address as string | null) ?? null,
      hasPaymentQr: Boolean(profile.has_qr),
    },
    totals: {
      billedAll,
      collectedAll,
      opening,
      outstanding: opening + billedAll - collectedAll,
      bills: n(totals.bills),
      payments: n(totals.payments),
      dispatches: n(totals.dispatches),
    },
    stores: stores.map((s) => ({
      id: s.id as string,
      name: s.name as string,
      address: (s.address as string | null) ?? null,
      firmNumber: (s.firmNumber as string | null) ?? null,
      createdAt: s.createdAt as Date,
      products: n(s.products),
      shops: n(s.shops),
      vehicles: n(s.vehicles),
      employees: n(s.employees),
      bills30: n(s.bills30),
    })),
    team: team.map((t) => ({
      userId: t.userId as string,
      name: t.name as string,
      email: (t.email as string | null) ?? null,
      phone: (t.phone as string | null) ?? null,
      role: t.role === "owner" ? "Owner" : "Employee",
      designation: (t.designation as string | null) ?? null,
      store: t.role === "owner" ? "All stores" : ((t.store as string | null) ?? null),
      joinedAt: t.joinedAt as Date,
      lastActiveAt: (t.lastActiveAt as Date | null) ?? null,
    })),
    weekly: weekly.map((w) => ({ week: w.week, bills: n(w.bills), total: n(w.total) })),
    recentBills: recentBills.map((b) => ({
      number: n(b.number),
      store: b.store as string,
      shop: b.shop as string,
      status: b.status as string,
      total: n(b.total),
      createdAt: b.createdAt as Date,
    })),
    recentPayments: recentPayments.map((p) => ({
      receivedOn: p.receivedOn as string,
      store: p.store as string,
      shop: p.shop as string,
      amount: n(p.amount),
      method: p.method as string,
    })),
    features: [
      { label: "Bills", used: n(totals.bills) > 0, detail: `${n(totals.bills)} bills` },
      { label: "Payments", used: n(totals.payments) > 0, detail: `${n(totals.payments)} recorded` },
      { label: "UPI payments", used: n(features.upi_payments) > 0, detail: `${n(features.upi_payments)} via UPI` },
      { label: "Stock tracking", used: n(features.stock_rows) > 0, detail: `${n(features.stock_rows)} stock rows` },
      { label: "Dispatch bills", used: n(features.dispatches) > 0, detail: `${n(features.dispatches)} trips` },
      { label: "Vehicles on bills", used: n(features.bills_with_vehicle) > 0, detail: `${n(features.bills_with_vehicle)} bills` },
      { label: "Assigned deliveries", used: n(features.assigned_bills) > 0, detail: `${n(features.assigned_bills)} bills` },
      { label: "Payment QR", used: Boolean(profile.has_qr), detail: profile.has_qr ? "Uploaded" : "Not added" },
      { label: "Store hours", used: n(features.stores_with_hours) > 0, detail: `${n(features.stores_with_hours)} stores` },
    ],
  };
}

/* -------------------------------- Users -------------------------------- */

export type UserRow = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: "Owner" | "Employee" | "No business";
  businessId: string | null;
  business: string | null;
  joinedAt: Date;
  lastActiveAt: Date | null;
  activeSessions: number;
  activeLast7Days: boolean;
  banned: boolean;
};

export async function listUsers(query?: string): Promise<UserRow[]> {
  await requireSuperAdmin();
  const q = query?.trim() ? `%${query.trim().replace(/[\\%_]/g, (m) => `\\${m}`)}%` : null;
  const list = await rows<Record<string, unknown>>(
    `
    select u.id, u.name,
      case when u.email like ${PLACEHOLDER_EMAIL} then null else u.email end email,
      coalesce(ep.phone, case when m.role = 'owner' then p.business_phone end) phone,
      m.role, o.id "businessId", o.name business, u."createdAt" "joinedAt", coalesce(u.banned, false) banned,
      (select max(greatest(s."updatedAt", s."createdAt")) from neon_auth.session s where s."userId" = u.id) "lastActiveAt",
      (select count(*) from neon_auth.session s where s."userId" = u.id and s."expiresAt" > now()) "activeSessions",
      exists (select 1 from neon_auth.session s where s."userId" = u.id
              and greatest(s."updatedAt", s."createdAt") > now() - interval '7 days') "activeLast7Days"
    from neon_auth."user" u
    left join lateral (select * from neon_auth.member mm where mm."userId" = u.id order by mm."createdAt" limit 1) m on true
    left join neon_auth.organization o on o.id = m."organizationId"
    left join organization_profile p on p.organization_id = o.id
    left join employee_profile ep on ep.user_id = u.id
    where $1::text is null or u.name ilike $1 or u.email ilike $1 or ep.phone ilike $1 or p.business_phone ilike $1 or o.name ilike $1
    order by u."createdAt" desc`,
    [q],
  );
  return list.map((r) => ({
    id: r.id as string,
    name: r.name as string,
    email: (r.email as string | null) ?? null,
    phone: (r.phone as string | null) ?? null,
    role: r.role == null ? "No business" : r.role === "owner" ? "Owner" : "Employee",
    businessId: (r.businessId as string | null) ?? null,
    business: (r.business as string | null) ?? null,
    joinedAt: r.joinedAt as Date,
    lastActiveAt: (r.lastActiveAt as Date | null) ?? null,
    activeSessions: n(r.activeSessions),
    activeLast7Days: Boolean(r.activeLast7Days),
    banned: Boolean(r.banned),
  }));
}

/* ------------------------------- System -------------------------------- */

export type SystemStatus = {
  db: { ok: boolean; latencyMs: number; version: string; sizeBytes: number; serverTime: Date | null; error?: string };
  connections: { byState: { state: string; count: number }[]; max: number };
  pool: { total: number; idle: number; waiting: number; max: number };
  tables: { schema: string; name: string; rows: number; bytes: number }[];
  migrations: { applied: number; lastAppliedAt: Date | null };
  slowQueries: { available: false } | { available: true; list: { query: string; calls: number; meanMs: number; totalMs: number }[] };
  checks: { label: string; hint: string; count: number }[];
};

export async function getSystemStatus(): Promise<SystemStatus> {
  await requireSuperAdmin();
  const started = performance.now();
  let ping: { version: string; size: string; now: Date } | undefined;
  let pingError: string | undefined;
  try {
    [ping] = await rows<{ version: string; size: string; now: Date }>(
      `select split_part(version(), ' on ', 1) version, pg_database_size(current_database()) size, now() now`,
    );
  } catch (err) {
    pingError = err instanceof Error ? err.message : String(err);
  }
  const latencyMs = Math.round(performance.now() - started);
  if (!ping) {
    return {
      db: { ok: false, latencyMs, version: "", sizeBytes: 0, serverTime: null, error: pingError },
      connections: { byState: [], max: 0 },
      pool: poolStats(),
      tables: [],
      migrations: { applied: 0, lastAppliedAt: null },
      slowQueries: { available: false },
      checks: [],
    };
  }

  const [conns, [max], tables, [mig], [checks], slow] = await Promise.all([
    rows<{ state: string; count: string }>(
      `select coalesce(state, 'background') state, count(*) count from pg_stat_activity
       where datname = current_database() group by 1 order by 2 desc`,
    ),
    rows<{ setting: string }>(`select setting from pg_settings where name = 'max_connections'`),
    rows<{ schema: string; name: string; rows: string; bytes: string }>(
      `select schemaname schema, relname name, n_live_tup rows, pg_total_relation_size(relid) bytes
       from pg_stat_user_tables where schemaname in ('public', 'neon_auth') order by pg_total_relation_size(relid) desc`,
    ),
    rows<{ applied: string; last: string | null }>(
      `select count(*) applied, max(created_at)::text last from drizzle.__drizzle_migrations`,
    ).catch(() => [{ applied: "0", last: null }]),
    rows<Record<string, string>>(`
      select
        (select count(*) from stock where quantity < 0) negative_stock,
        (select count(*) from deliveries d where d.total <> coalesce((select sum(line_total) from delivery_items i where i.delivery_id = d.id), 0)) bad_totals,
        (select count(*) from dispatches where status = 'out' and out_at < now() - interval '2 days') stuck_dispatches,
        (select count(*) from neon_auth.organization o left join organization_profile p on p.organization_id = o.id where p.organization_id is null) incomplete_orgs,
        (select count(*) from organization_profile p where not exists (select 1 from stores s where s.organization_id = p.organization_id)) no_store,
        (select count(*) from neon_auth.member m where m.role <> 'owner'
           and not exists (select 1 from employee_profile ep where ep.user_id = m."userId")) no_profile,
        (select count(*) from neon_auth."user" u where not exists (select 1 from neon_auth.member m where m."userId" = u.id)) no_membership`),
    rows<{ query: string; calls: string; mean: string; total: string }>(
      `select query, calls, mean_exec_time mean, total_exec_time total from pg_stat_statements
       where dbid = (select oid from pg_database where datname = current_database())
       order by mean_exec_time desc limit 10`,
    ).catch(() => null),
  ]);

  return {
    db: { ok: true, latencyMs, version: ping.version, sizeBytes: n(ping.size), serverTime: ping.now },
    connections: { byState: conns.map((c) => ({ state: c.state, count: n(c.count) })), max: n(max?.setting) },
    pool: poolStats(),
    tables: tables.map((t) => ({ schema: t.schema, name: t.name, rows: n(t.rows), bytes: n(t.bytes) })),
    migrations: { applied: n(mig.applied), lastAppliedAt: mig.last ? new Date(Number(mig.last)) : null },
    slowQueries: slow
      ? { available: true, list: slow.map((s) => ({ query: s.query, calls: n(s.calls), meanMs: n(s.mean), totalMs: n(s.total) })) }
      : { available: false },
    checks: [
      { label: "Stock below zero", hint: "Products whose stock went negative (delivered more than was recorded).", count: n(checks.negative_stock) },
      { label: "Bill total ≠ items", hint: "Bills whose total doesn't match the sum of their lines.", count: n(checks.bad_totals) },
      { label: "Dispatch out > 2 days", hint: "Vehicles still marked out after two days.", count: n(checks.stuck_dispatches) },
      { label: "Unfinished sign-ups", hint: "Organizations without a business profile.", count: n(checks.incomplete_orgs) },
      { label: "Businesses with no store", hint: "Finished sign-up but never added a store.", count: n(checks.no_store) },
      { label: "Employees without a profile", hint: "Older email-only employee accounts.", count: n(checks.no_profile) },
      { label: "Users with no business", hint: "Accounts that belong to no organization (includes the super admin).", count: n(checks.no_membership) },
    ],
  };
}

function poolStats() {
  return { total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount, max: pool.options.max ?? 10 };
}

/* ------------------------------ Audit log ------------------------------ */

export type AuditRow = { id: string; adminEmail: string; action: string; business: string | null; targetOrgId: string | null; detail: string | null; ipAddress: string | null; createdAt: Date };

export async function listAuditLog(limit = 200): Promise<AuditRow[]> {
  await requireSuperAdmin();
  return rows<AuditRow>(
    `select a.id, a.admin_email "adminEmail", a.action, o.name business, a.target_org_id "targetOrgId", a.detail,
            a.ip_address "ipAddress", a.created_at "createdAt"
     from admin_audit_log a left join neon_auth.organization o on o.id = a.target_org_id
     order by a.created_at desc limit $1`,
    [limit],
  );
}
