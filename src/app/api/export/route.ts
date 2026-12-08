import type { NextRequest } from "next/server";
import { AuthContextError } from "@/lib/auth-context";
import { exportCompanyData } from "@/lib/export/company-data";
import { toCsvZip, toXlsx } from "@/lib/export/spreadsheet";

/**
 * GET /api/export?format=xlsx|csv: downloads all of the business's data
 * (Settings → Export data). Owner-only; the business comes from the session.
 *   xlsx  one workbook, one sheet per kind of record
 *   csv   a .zip with one .csv per kind of record (CSV has no sheets)
 */
export async function GET(request: NextRequest) {
  const format = request.nextUrl.searchParams.get("format") === "csv" ? "csv" : "xlsx";

  let data: Awaited<ReturnType<typeof exportCompanyData>>;
  try {
    data = await exportCompanyData();
  } catch (err) {
    if (err instanceof AuthContextError) {
      const status = err.code === "UNAUTHENTICATED" ? 401 : 403;
      return Response.json({ error: err.code }, { status });
    }
    console.error("[export] failed", err);
    return Response.json({ error: "EXPORT_FAILED" }, { status: 500 });
  }

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const slug = data.businessName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "business";
  const base = `${slug}-radius-export-${today}`;

  const [body, type, file] =
    format === "csv"
      ? [toCsvZip(data.sheets), "application/zip", `${base}-csv.zip`]
      : [toXlsx(data.sheets), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", `${base}.xlsx`];

  return new Response(body as BodyInit, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
