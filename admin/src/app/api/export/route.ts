import { NextResponse, type NextRequest } from "next/server";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { getDb, isDbConfigured } from "@/db";
import {
  adMetricsDaily,
  aqiDaily,
  ga4Daily,
  gscDaily,
  leads,
  sales,
  vercelSnapshots,
} from "@/db/schema";
import { resolveDateRange } from "@/lib/analytics/metrics";
import { executeAiTool } from "@/lib/ai/tools";
import { requireAuth } from "@/lib/auth/guard";
import { parseDemoFlag, rowsToExcelCsv } from "@/lib/export/csv";

const VALID_DATASETS = new Set([
  "daily_funnel",
  "channel_romi",
  "unit_economics",
  "meta_campaigns",
  "seo_opportunities",
  "sales",
  "leads",
  "meta_ads",
  "ga4",
  "gsc",
  "vercel",
  "aqi",
]);

export async function GET(request: NextRequest) {
  const denied = await requireAuth(request, { allowApiKey: true });
  if (denied) return denied;

  const { searchParams } = request.nextUrl;
  const dataset = String(searchParams.get("dataset") || "daily_funnel").trim();
  const format = searchParams.get("format") === "csv" ? "csv" : "json";
  const isDemo = parseDemoFlag(searchParams.get("demo"));
  const range = resolveDateRange(searchParams.get("from"), searchParams.get("to"));

  if (!VALID_DATASETS.has(dataset)) {
    return NextResponse.json(
      { ok: false, error: `Неизвестный dataset. Доступны: ${Array.from(VALID_DATASETS).join(", ")}` },
      { status: 400 },
    );
  }

  if (!isDbConfigured()) {
    return NextResponse.json({ ok: false, error: "DATABASE_URL не настроен" }, { status: 503 });
  }

  const db = getDb();
  const ctx = { defaultFrom: range.from, defaultTo: range.to, isDemo };
  let rows: Array<Record<string, unknown>> = [];

  if (dataset === "daily_funnel") {
    const res = await executeAiTool("get_daily_funnel", {}, ctx);
    rows = (res.days as Array<Record<string, unknown>>) || [];
  } else if (dataset === "channel_romi") {
    const res = await executeAiTool("get_channel_romi", {}, ctx);
    rows = (res.channels as Array<Record<string, unknown>>) || [];
  } else if (dataset === "unit_economics") {
    const res = await executeAiTool("get_sku_unit_economics", {}, ctx);
    rows = (res.skus as Array<Record<string, unknown>>) || [];
  } else if (dataset === "meta_campaigns") {
    const res = await executeAiTool("get_meta_campaigns", {}, ctx);
    rows = (res.campaigns as Array<Record<string, unknown>>) || [];
  } else if (dataset === "seo_opportunities") {
    const res = await executeAiTool("get_seo_opportunities", { limit: 50 }, ctx);
    rows = (res.quick_win_opportunities as Array<Record<string, unknown>>) || [];
  } else if (dataset === "sales") {
    rows = (await db
      .select()
      .from(sales)
      .where(and(eq(sales.isDemo, isDemo), gte(sales.saleDate, range.from), lte(sales.saleDate, range.to)))
      .orderBy(desc(sales.saleDate), desc(sales.id))) as unknown as Array<Record<string, unknown>>;
  } else if (dataset === "leads") {
    rows = (await db
      .select()
      .from(leads)
      .where(and(eq(leads.isDemo, isDemo), gte(leads.leadDate, range.from), lte(leads.leadDate, range.to)))
      .orderBy(desc(leads.leadDate), desc(leads.id))) as unknown as Array<Record<string, unknown>>;
  } else if (dataset === "meta_ads") {
    rows = (await db
      .select()
      .from(adMetricsDaily)
      .where(
        and(
          eq(adMetricsDaily.isDemo, isDemo),
          gte(adMetricsDaily.metricDate, range.from),
          lte(adMetricsDaily.metricDate, range.to),
        ),
      )
      .orderBy(desc(adMetricsDaily.metricDate))) as unknown as Array<Record<string, unknown>>;
  } else if (dataset === "ga4") {
    rows = (await db
      .select()
      .from(ga4Daily)
      .where(and(eq(ga4Daily.isDemo, isDemo), gte(ga4Daily.metricDate, range.from), lte(ga4Daily.metricDate, range.to)))
      .orderBy(desc(ga4Daily.metricDate))) as unknown as Array<Record<string, unknown>>;
  } else if (dataset === "gsc") {
    rows = (await db
      .select()
      .from(gscDaily)
      .where(and(eq(gscDaily.isDemo, isDemo), gte(gscDaily.metricDate, range.from), lte(gscDaily.metricDate, range.to)))
      .orderBy(desc(gscDaily.metricDate))) as unknown as Array<Record<string, unknown>>;
  } else if (dataset === "vercel") {
    rows = (await db
      .select()
      .from(vercelSnapshots)
      .where(
        and(
          eq(vercelSnapshots.isDemo, isDemo),
          gte(vercelSnapshots.snapshotDate, range.from),
          lte(vercelSnapshots.snapshotDate, range.to),
        ),
      )
      .orderBy(desc(vercelSnapshots.snapshotDate))) as unknown as Array<Record<string, unknown>>;
  } else if (dataset === "aqi") {
    rows = (await db
      .select()
      .from(aqiDaily)
      .where(and(eq(aqiDaily.isDemo, isDemo), gte(aqiDaily.metricDate, range.from), lte(aqiDaily.metricDate, range.to)))
      .orderBy(desc(aqiDaily.metricDate))) as unknown as Array<Record<string, unknown>>;
  }

  if (format === "csv") {
    const csv = rowsToExcelCsv(rows);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="aera-${dataset}-${range.from}-${range.to}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  return NextResponse.json({
    ok: true,
    dataset,
    demo: isDemo,
    range: { from: range.from, to: range.to },
    count: rows.length,
    rows,
  });
}
