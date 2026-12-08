import "server-only";
import { pool } from "@/lib/db";
import { requireOwner } from "@/lib/auth-context";
import { EMPLOYEE_EMAIL_DOMAIN } from "@/lib/employees";
import type { Cell, Sheet } from "./spreadsheet";

/**
 * Everything the business has in Radius, one sheet per kind of record, for
 * "Export data" in Settings. Owner-only, across all stores. The tenant comes
 * from the session; every query filters on organization_id = $1.
 *
 * Read in one read-only, repeatable-read transaction so the sheets agree with
 * each other (e.g. bill items match bills) even if someone is billing meanwhile.
 * Times are shown in India time, like the rest of the app.
 */
export async function exportCompanyData(): Promise<{ businessName: string; sheets: Sheet[] }> {
  const { orgId } = await requireOwner();

  const client = await pool.connect();
  try {
    await client.query("begin transaction isolation level repeatable read read only");
    const q = async (text: string) => (await client.query({ text, values: [orgId], rowMode: "array" })).rows as Cell[][];

    const business = await q(`
      select o.name, p.business_phone, p.whatsapp_number, p.telegram_chat_id, p.contact_email, p.address,
             ds.name, ${ts("o.\"createdAt\"")}
      from neon_auth.organization o
      left join organization_profile p on p.organization_id = o.id
      left join stores ds on ds.id = p.default_store_id and ds.organization_id = o.id
      where o.id = $1`);

    const stores = await q(`
      select name, address, firm_number, to_char(opens_at, 'HH24:MI'), to_char(closes_at, 'HH24:MI'), ${ts("created_at")}
      from stores where organization_id = $1
      order by created_at`);

    const employees = await q(`
      select u.name,
             case when m.role = 'owner' then 'Owner' else 'Employee' end,
             case when m.role = 'owner' then op.business_phone else ep.phone end,
             case when u.email like '%@${EMPLOYEE_EMAIL_DOMAIN}' then null else u.email end,
             ep.designation,
             case when m.role = 'owner' then 'All stores' else s.name end,
             ${ts("m.\"createdAt\"")}
      from neon_auth.member m
      join neon_auth."user" u on u.id = m."userId"
      left join employee_profile ep on ep.user_id = m."userId" and ep.organization_id = m."organizationId"
      left join organization_profile op on op.organization_id = m."organizationId"
      left join stores s on s.organization_id = m."organizationId" and s.id = coalesce(
        ep.store_id,
        (select st.id from stores st where st.organization_id = m."organizationId" order by st.created_at limit 1))
      where m."organizationId" = $1
      order by (m.role = 'owner') desc, lower(u.name)`);

    const products = await q(`
      select s.name, p.name, p.price, p.size_value::float8, p.size_unit, p.unit, p.hsn_code, ${ts("p.created_at")}
      from products p join stores s on s.id = p.store_id
      where p.organization_id = $1
      order by s.created_at, lower(p.name)`);

    const inventory = await q(`
      select s.name, p.name, p.size_value::float8 || ' ' || p.size_unit, k.quantity, k.low_stock_at,
             case when k.quantity <= 0 then 'Out of stock' when k.quantity <= k.low_stock_at then 'Low' else 'OK' end,
             ${ts("k.updated_at")}
      from stock k
      join stores s on s.id = k.store_id
      join products p on p.id = k.product_id
      where k.organization_id = $1
      order by s.created_at, lower(p.name)`);

    const shops = await q(`
      select s.name, sh.firm_name, sh.firm_address, sh.owner_name, sh.mobile, sh.opening_balance,
             coalesce(d.billed, 0), coalesce(pay.paid, 0),
             sh.opening_balance + coalesce(d.billed, 0) - coalesce(pay.paid, 0),
             ${ts("sh.created_at")}
      from shops sh
      join stores s on s.id = sh.store_id
      left join (select shop_id, sum(total) billed from deliveries
                 where organization_id = $1 and status = 'delivered' group by shop_id) d on d.shop_id = sh.id
      left join (select shop_id, sum(amount) paid from payments
                 where organization_id = $1 group by shop_id) pay on pay.shop_id = sh.id
      where sh.organization_id = $1
      order by s.created_at, lower(sh.firm_name)`);

    const vehicles = await q(`
      select s.name, v.number, v.type, ${ts("v.created_at")}
      from vehicles v join stores s on s.id = v.store_id
      where v.organization_id = $1
      order by s.created_at, v.number`);

    const bills = await q(`
      select d.number, s.name, sh.firm_name, coalesce(v.number, ''), au.name, d.status,
             to_char(d.scheduled_for, 'YYYY-MM-DD'), d.total, ${ts("d.delivered_at")}, d.notes, cu.name, ${ts("d.created_at")}
      from deliveries d
      join stores s on s.id = d.store_id
      join shops sh on sh.id = d.shop_id
      left join vehicles v on v.id = d.vehicle_id
      left join neon_auth."user" au on au.id = d.assigned_to
      left join neon_auth."user" cu on cu.id = d.created_by
      where d.organization_id = $1
      order by d.number`);

    const billItems = await q(`
      select d.number, s.name, sh.firm_name, i.product_name, i.unit_price, i.quantity, i.discount, i.line_total
      from delivery_items i
      join deliveries d on d.id = i.delivery_id
      join stores s on s.id = d.store_id
      join shops sh on sh.id = d.shop_id
      where i.organization_id = $1
      order by d.number, i.product_name`);

    const payments = await q(`
      select to_char(p.received_on, 'YYYY-MM-DD'), s.name, sh.firm_name, p.amount, p.method, d.number, u.name, p.note,
             ${ts("p.created_at")}
      from payments p
      join stores s on s.id = p.store_id
      join shops sh on sh.id = p.shop_id
      left join deliveries d on d.id = p.delivery_id
      left join neon_auth."user" u on u.id = p.received_by
      where p.organization_id = $1
      order by p.received_on, p.created_at`);

    const dispatches = await q(`
      select x.number, s.name, x.vehicle_number, x.status, ${ts("x.out_at")}, ou.name, ${ts("x.returned_at")}, ru.name
      from dispatches x
      join stores s on s.id = x.store_id
      left join neon_auth."user" ou on ou.id = x.out_by
      left join neon_auth."user" ru on ru.id = x.returned_by
      where x.organization_id = $1
      order by x.number`);

    const dispatchItems = await q(`
      select x.number, x.vehicle_number, i.product_name, i.quantity_out, i.quantity_returned,
             case when i.quantity_returned is null then null else i.quantity_out - i.quantity_returned end,
             i.return_reason
      from dispatch_items i
      join dispatches x on x.id = i.dispatch_id
      where i.organization_id = $1
      order by x.number, i.product_name`);

    await client.query("commit");

    const text = (header: string) => ({ header });
    const num = (header: string) => ({ header, type: "number" as const });
    const money = (header: string) => ({ header, type: "money" as const });

    return {
      businessName: String(business[0]?.[0] ?? "business"),
      sheets: [
        {
          name: "Business",
          columns: [text("Business name"), text("Business phone"), text("WhatsApp"), text("Telegram chat ID"), text("Contact email"), text("Address"), text("Default store"), text("Created")],
          rows: business,
        },
        {
          name: "Stores",
          columns: [text("Store"), text("Address"), text("Firm number / GSTIN"), text("Opens at"), text("Closes at"), text("Created")],
          rows: stores,
        },
        {
          name: "Employees",
          columns: [text("Name"), text("Role"), text("Phone"), text("Email"), text("Designation"), text("Store"), text("Joined")],
          rows: employees,
        },
        {
          name: "Products",
          columns: [text("Store"), text("Product"), money("Price"), num("Size"), text("Size unit"), text("Sold per"), text("HSN code"), text("Created")],
          rows: products,
        },
        {
          name: "Inventory",
          columns: [text("Store"), text("Product"), text("Size"), num("Quantity"), num("Low stock at"), text("Status"), text("Updated")],
          rows: inventory,
        },
        {
          name: "Shops",
          columns: [text("Store"), text("Firm name"), text("Address"), text("Owner"), text("Mobile"), money("Opening balance"), money("Delivered bills"), money("Payments"), money("Balance due"), text("Created")],
          rows: shops,
        },
        {
          name: "Vehicles",
          columns: [text("Store"), text("Number"), text("Type"), text("Created")],
          rows: vehicles,
        },
        {
          name: "Bills",
          columns: [num("Bill #"), text("Store"), text("Shop"), text("Vehicle"), text("Assigned to"), text("Status"), text("Scheduled for"), money("Total"), text("Delivered at"), text("Notes"), text("Created by"), text("Created")],
          rows: bills,
        },
        {
          name: "Bill items",
          columns: [num("Bill #"), text("Store"), text("Shop"), text("Product"), money("Unit price"), num("Quantity"), money("Discount"), money("Line total")],
          rows: billItems,
        },
        {
          name: "Payments",
          columns: [text("Received on"), text("Store"), text("Shop"), money("Amount"), text("Method"), num("Bill #"), text("Received by"), text("Note"), text("Recorded")],
          rows: payments,
        },
        {
          name: "Dispatches",
          columns: [num("Dispatch #"), text("Store"), text("Vehicle"), text("Status"), text("Out at"), text("Out by"), text("Returned at"), text("Returned by")],
          rows: dispatches,
        },
        {
          name: "Dispatch items",
          columns: [num("Dispatch #"), text("Vehicle"), text("Product"), num("Quantity out"), num("Quantity returned"), num("Sold"), text("Return reason")],
          rows: dispatchItems,
        },
      ],
    };
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** A timestamptz as "YYYY-MM-DD HH:MM" in India time (null stays null). */
const ts = (col: string) => `to_char(${col} at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI')`;
