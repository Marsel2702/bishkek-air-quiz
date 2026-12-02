import { NextResponse, type NextRequest } from "next/server";
import { and, desc, eq, gte, lte, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb, isDbConfigured } from "@/db";
import { adMetricsDaily } from "@/db/schema";
import { getBishkekTodayIso } from "@/lib/analytics/metrics";
import { requireAuth } from "@/lib/auth/guard";
import { getCurrentFxRate } from "@/lib/connectors/types";

const createSpendSchema = z.object({
  metricDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  platform: z.enum(["lalafo", "bloggers", "instagram_organic", "other"]).default("lalafo"),
  campaignName: z.string().min(1).max(160),
  spendKgs: z.coerce.number().min(0).max(1_000_000),
  impressions: z.coerce.number().int().min(0).default(0),
  clicks: z.coerce.number().int().min(0).default(0),
  leadsCount: z.coerce.number().int().min(0).default(0),
  isDemo: z.boolean().default(false),
});

export async function GET(request: NextRequest) {
  const denied = await requireAuth(request);
  if (denied) return denied;
  if (!isDbConfigured()) return NextResponse.json({ ok: true, dbConfigured: false, items: [] });

  const { searchParams } = request.nextUrl;
  const isDemo = searchParams.get("demo") === "true";
  const from = searchParams.get("from");
  const to = searchParams.get("to");

  const conditions = [eq(adMetricsDaily.isDemo, isDemo), ne(adMetricsDaily.platform, "meta_ads")];
  if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) conditions.push(gte(adMetricsDaily.metricDate, from));
  if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) conditions.push(lte(adMetricsDaily.metricDate, to));

  const db = getDb();
  const rows = await db
    .select()
    .from(adMetricsDaily)
    .where(and(...conditions))
    .orderBy(desc(adMetricsDaily.metricDate), desc(adMetricsDaily.id))
    .limit(200);

  return NextResponse.json({ ok: true, dbConfigured: true, items: rows });
}

export async function POST(request: NextRequest) {
  const denied = await requireAuth(request);
  if (denied) return denied;
  if (!isDbConfigured()) {
    return NextResponse.json({ ok: false, error: "DATABASE_URL не настроен" }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Некорректный JSON" }, { status: 400 });
  }

  const parsed = createSpendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Ошибка валидации" }, { status: 400 });
  }

  const d = parsed.data;
  const fxRate = await getCurrentFxRate();
  const metricDate = d.metricDate || getBishkekTodayIso();
  const spendUsd = fxRate > 0 ? d.spendKgs / fxRate : 0;

  const db = getDb();
  const [inserted] = await db
    .insert(adMetricsDaily)
    .values({
      metricDate,
      platform: d.platform,
      campaignId: `${d.platform}_${Date.now()}`,
      campaignName: d.campaignName,
      adsetName: "",
      adName: d.campaignName,
      spendUsd: spendUsd.toFixed(4),
      fxRateUsed: fxRate.toFixed(4),
      spendKgs: d.spendKgs.toFixed(2),
      impressions: d.impressions,
      reach: d.impressions,
      clicks: d.clicks,
      ctr: d.impressions > 0 ? ((d.clicks / d.impressions) * 100).toFixed(4) : "0",
      leadsCount: d.leadsCount,
      isDemo: d.isDemo,
    })
    .returning();

  return NextResponse.json({ ok: true, item: inserted }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const denied = await requireAuth(request);
  if (denied) return denied;
  if (!isDbConfigured()) {
    return NextResponse.json({ ok: false, error: "DATABASE_URL не настроен" }, { status: 503 });
  }

  const id = Number(request.nextUrl.searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ ok: false, error: "Некорректный ID" }, { status: 400 });
  }

  const db = getDb();
  const deleted = await db
    .delete(adMetricsDaily)
    .where(eq(adMetricsDaily.id, id))
    .returning({ id: adMetricsDaily.id });
  if (deleted.length === 0) {
    return NextResponse.json({ ok: false, error: "Запись не найдена" }, { status: 404 });
  }
  return NextResponse.json({ ok: true, deletedId: id });
}
