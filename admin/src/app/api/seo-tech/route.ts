import { NextResponse, type NextRequest } from "next/server";
import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { getDb, isDbConfigured } from "@/db";
import { gscDaily, vercelSnapshots, webEvents } from "@/db/schema";
import { resolveDateRange } from "@/lib/analytics/metrics";
import { requireAuth } from "@/lib/auth/guard";

export async function GET(request: NextRequest) {
  const denied = await requireAuth(request);
  if (denied) return denied;

  const { searchParams } = request.nextUrl;
  const isDemo = searchParams.get("demo") === "true";
  const range = resolveDateRange(searchParams.get("from"), searchParams.get("to"));

  if (!isDbConfigured()) {
    return NextResponse.json({
      ok: true,
      dbConfigured: false,
      range,
      gsc: null,
      vercel: { deployments: [] },
      telemetry: null,
    });
  }

  const db = getDb();
  const [gscRows, deployments, dailyWebRows, topPagesRows, refRows, deviceRows, vitalsRows] = await Promise.all([
    db
      .select()
      .from(gscDaily)
      .where(
        and(eq(gscDaily.isDemo, isDemo), gte(gscDaily.metricDate, range.from), lte(gscDaily.metricDate, range.to)),
      ),
    db
      .select()
      .from(vercelSnapshots)
      .where(eq(vercelSnapshots.isDemo, isDemo))
      .orderBy(desc(vercelSnapshots.snapshotDate), desc(vercelSnapshots.id))
      .limit(20),
    db
      .select({
        date: webEvents.eventDate,
        pageviews: sql<number>`count(*) filter (where ${webEvents.eventType} = 'pageview')::int`,
        whatsappClicks: sql<number>`count(*) filter (where ${webEvents.eventType} = 'whatsapp_click')::int`,
      })
      .from(webEvents)
      .where(
        and(eq(webEvents.isDemo, isDemo), gte(webEvents.eventDate, range.from), lte(webEvents.eventDate, range.to)),
      )
      .groupBy(webEvents.eventDate)
      .orderBy(webEvents.eventDate),
    db
      .select({
        path: webEvents.path,
        views: sql<number>`count(*)::int`,
      })
      .from(webEvents)
      .where(
        and(
          eq(webEvents.isDemo, isDemo),
          eq(webEvents.eventType, "pageview"),
          gte(webEvents.eventDate, range.from),
          lte(webEvents.eventDate, range.to),
        ),
      )
      .groupBy(webEvents.path)
      .orderBy(sql`count(*) desc`)
      .limit(10),
    db
      .select({
        referrer: sql<string>`coalesce(${webEvents.referrerHost}, 'Прямой заход')`,
        views: sql<number>`count(*)::int`,
      })
      .from(webEvents)
      .where(
        and(
          eq(webEvents.isDemo, isDemo),
          eq(webEvents.eventType, "pageview"),
          gte(webEvents.eventDate, range.from),
          lte(webEvents.eventDate, range.to),
        ),
      )
      .groupBy(sql`coalesce(${webEvents.referrerHost}, 'Прямой заход')`)
      .orderBy(sql`count(*) desc`)
      .limit(10),
    db
      .select({
        device: sql<string>`coalesce(${webEvents.deviceType}, 'unknown')`,
        views: sql<number>`count(*)::int`,
      })
      .from(webEvents)
      .where(
        and(
          eq(webEvents.isDemo, isDemo),
          eq(webEvents.eventType, "pageview"),
          gte(webEvents.eventDate, range.from),
          lte(webEvents.eventDate, range.to),
        ),
      )
      .groupBy(sql`coalesce(${webEvents.deviceType}, 'unknown')`),
    db
      .select({
        avgLcpMs: sql<number | null>`round(avg(${webEvents.lcpMs}))::int`,
        avgCls: sql<string | null>`round(avg(${webEvents.cls}), 4)::text`,
        avgInpMs: sql<number | null>`round(avg(${webEvents.inpMs}))::int`,
        samples: sql<number>`count(*)::int`,
      })
      .from(webEvents)
      .where(
        and(
          eq(webEvents.isDemo, isDemo),
          eq(webEvents.eventType, "web_vital"),
          gte(webEvents.eventDate, range.from),
          lte(webEvents.eventDate, range.to),
        ),
      ),
  ]);

  let totalClicks = 0;
  let totalImpressions = 0;
  let posWeighted = 0;

  const gscDailyMap = new Map<string, { date: string; clicks: number; impressions: number }>();
  const queryMap = new Map<
    string,
    { query: string; page: string; clicks: number; impressions: number; posWeighted: number }
  >();

  for (const r of gscRows) {
    const cl = r.clicks || 0;
    const imp = r.impressions || 0;
    const pos = Number(r.position) || 0;
    totalClicks += cl;
    totalImpressions += imp;
    posWeighted += pos * Math.max(1, imp);

    const d = gscDailyMap.get(r.metricDate) ?? { date: r.metricDate, clicks: 0, impressions: 0 };
    d.clicks += cl;
    d.impressions += imp;
    gscDailyMap.set(r.metricDate, d);

    const qKey = `${r.query}|${r.page}`;
    const q = queryMap.get(qKey) ?? { query: r.query, page: r.page, clicks: 0, impressions: 0, posWeighted: 0 };
    q.clicks += cl;
    q.impressions += imp;
    q.posWeighted += pos * Math.max(1, imp);
    queryMap.set(qKey, q);
  }

  const queries = Array.from(queryMap.values())
    .map((q) => {
      const avgPosition = Math.round((q.posWeighted / Math.max(1, q.impressions)) * 10) / 10;
      const ctrPct = q.impressions > 0 ? Math.round((q.clicks / q.impressions) * 10000) / 100 : 0;
      return {
        query: q.query,
        page: q.page,
        clicks: q.clicks,
        impressions: q.impressions,
        ctrPct,
        avgPosition,
      };
    })
    .sort((a, b) => b.impressions - a.impressions);

  const opportunities = queries.filter(
    (q) => q.impressions >= 30 && q.avgPosition >= 4 && q.avgPosition <= 20 && q.ctrPct < 5,
  );

  const vitals = vitalsRows[0] ?? { avgLcpMs: null, avgCls: null, avgInpMs: null, samples: 0 };

  return NextResponse.json({
    ok: true,
    dbConfigured: true,
    range,
    gsc: {
      kpis: {
        clicks: totalClicks,
        impressions: totalImpressions,
        ctrPct: totalImpressions > 0 ? Math.round((totalClicks / totalImpressions) * 10000) / 100 : 0,
        avgPosition:
          totalImpressions > 0 ? Math.round((posWeighted / totalImpressions) * 10) / 10 : 0,
      },
      dailySeries: Array.from(gscDailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
      queries: queries.slice(0, 100),
      opportunities: opportunities.slice(0, 50),
    },
    vercel: {
      deployments,
    },
    telemetry: {
      dailySeries: dailyWebRows,
      topPages: topPagesRows,
      referrers: refRows,
      devices: deviceRows,
      vitals: {
        avgLcpMs: vitals.avgLcpMs,
        avgCls: vitals.avgCls !== null ? Number(vitals.avgCls) : null,
        avgInpMs: vitals.avgInpMs,
        samples: vitals.samples,
      },
    },
  });
}
