import { NextResponse, type NextRequest } from "next/server";
import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { getDb, isDbConfigured } from "@/db";
import {
  adMetricsDaily,
  aiReports,
  aqiDaily,
  ga4Daily,
  gscDaily,
  leads,
  sales,
  webEvents,
} from "@/db/schema";
import {
  aggregateSalesOrders,
  computeDeltaPct,
  computeMarketingRoi,
  formatChannelLabel,
  resolveDateRange,
  round2,
} from "@/lib/analytics/metrics";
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
      isDemo,
      range,
      hasData: false,
      kpis: null,
      dailySeries: [],
      funnel: null,
      channels: [],
      topSkus: [],
      latestAiReport: null,
    });
  }

  const db = getDb();

  const [
    curSales,
    prevSales,
    curLeads,
    prevLeads,
    curAds,
    prevAds,
    curGa4,
    curGsc,
    curWeb,
    curAqi,
    latestReportRows,
  ] = await Promise.all([
    db
      .select()
      .from(sales)
      .where(and(eq(sales.isDemo, isDemo), gte(sales.saleDate, range.from), lte(sales.saleDate, range.to))),
    db
      .select()
      .from(sales)
      .where(and(eq(sales.isDemo, isDemo), gte(sales.saleDate, range.prevFrom), lte(sales.saleDate, range.prevTo))),
    db
      .select()
      .from(leads)
      .where(and(eq(leads.isDemo, isDemo), gte(leads.leadDate, range.from), lte(leads.leadDate, range.to))),
    db
      .select()
      .from(leads)
      .where(and(eq(leads.isDemo, isDemo), gte(leads.leadDate, range.prevFrom), lte(leads.leadDate, range.prevTo))),
    db
      .select()
      .from(adMetricsDaily)
      .where(
        and(
          eq(adMetricsDaily.isDemo, isDemo),
          gte(adMetricsDaily.metricDate, range.from),
          lte(adMetricsDaily.metricDate, range.to),
        ),
      ),
    db
      .select()
      .from(adMetricsDaily)
      .where(
        and(
          eq(adMetricsDaily.isDemo, isDemo),
          gte(adMetricsDaily.metricDate, range.prevFrom),
          lte(adMetricsDaily.metricDate, range.prevTo),
        ),
      ),
    db
      .select()
      .from(ga4Daily)
      .where(and(eq(ga4Daily.isDemo, isDemo), gte(ga4Daily.metricDate, range.from), lte(ga4Daily.metricDate, range.to))),
    db
      .select()
      .from(gscDaily)
      .where(and(eq(gscDaily.isDemo, isDemo), gte(gscDaily.metricDate, range.from), lte(gscDaily.metricDate, range.to))),
    db
      .select({
        pageviews: sql<number>`count(*) filter (where ${webEvents.eventType} = 'pageview')::int`,
      })
      .from(webEvents)
      .where(
        and(eq(webEvents.isDemo, isDemo), gte(webEvents.eventDate, range.from), lte(webEvents.eventDate, range.to)),
      ),
    db
      .select()
      .from(aqiDaily)
      .where(and(eq(aqiDaily.isDemo, isDemo), gte(aqiDaily.metricDate, range.from), lte(aqiDaily.metricDate, range.to))),
    db
      .select()
      .from(aiReports)
      .where(eq(aiReports.isDemo, isDemo))
      .orderBy(desc(aiReports.createdAt))
      .limit(1),
  ]);

  const curOrderAgg = aggregateSalesOrders(curSales);
  const prevOrderAgg = aggregateSalesOrders(prevSales);

  const curAdSpendKgs = round2(curAds.reduce((acc, r) => acc + (Number(r.spendKgs) || 0), 0));
  const curAdSpendUsd = round2(curAds.reduce((acc, r) => acc + (Number(r.spendUsd) || 0), 0));
  const prevAdSpendKgs = round2(prevAds.reduce((acc, r) => acc + (Number(r.spendKgs) || 0), 0));

  const curRoi = computeMarketingRoi({
    revenueKgs: curOrderAgg.revenueKgs,
    grossProfitKgs: curOrderAgg.grossProfitKgs,
    adSpendKgs: curAdSpendKgs,
    orders: curOrderAgg.orders,
  });
  const prevRoi = computeMarketingRoi({
    revenueKgs: prevOrderAgg.revenueKgs,
    grossProfitKgs: prevOrderAgg.grossProfitKgs,
    adSpendKgs: prevAdSpendKgs,
    orders: prevOrderAgg.orders,
  });

  const ga4Sessions = curGa4.reduce((acc, r) => acc + (r.sessions || 0), 0);
  const webPageviews = curWeb[0]?.pageviews ?? 0;
  const visitsTotal = ga4Sessions > 0 ? ga4Sessions : webPageviews;

  const aqiValues = curAqi.map((a) => a.usAqiMedian).filter((n) => Number.isFinite(n));
  const avgAqi = aqiValues.length > 0 ? Math.round(aqiValues.reduce((a, b) => a + b, 0) / aqiValues.length) : null;

  // Дневной ряд для графика
  const dayMap = new Map<
    string,
    {
      date: string;
      revenueKgs: number;
      grossProfitKgs: number;
      adSpendKgs: number;
      netProfitKgs: number;
      ordersSet: Set<string>;
      leads: number;
      aqi: number | null;
    }
  >();

  const ensureDay = (d: string) => {
    let entry = dayMap.get(d);
    if (!entry) {
      entry = {
        date: d,
        revenueKgs: 0,
        grossProfitKgs: 0,
        adSpendKgs: 0,
        netProfitKgs: 0,
        ordersSet: new Set<string>(),
        leads: 0,
        aqi: null,
      };
      dayMap.set(d, entry);
    }
    return entry;
  };

  for (const s of curSales) {
    if (s.status !== "completed") continue;
    const entry = ensureDay(s.saleDate);
    entry.ordersSet.add(s.orderGroupId);
    entry.revenueKgs += Number(s.totalRevenueKgs) || 0;
    entry.grossProfitKgs += Number(s.netProfitKgs) || 0;
  }
  for (const a of curAds) {
    const entry = ensureDay(a.metricDate);
    entry.adSpendKgs += Number(a.spendKgs) || 0;
  }
  for (const l of curLeads) {
    const entry = ensureDay(l.leadDate);
    entry.leads += 1;
  }
  for (const aq of curAqi) {
    const entry = ensureDay(aq.metricDate);
    entry.aqi = aq.usAqiMedian;
  }

  const dailySeries = Array.from(dayMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => ({
      date: d.date,
      revenueKgs: round2(d.revenueKgs),
      adSpendKgs: round2(d.adSpendKgs),
      netProfitKgs: round2(d.grossProfitKgs - d.adSpendKgs),
      orders: d.ordersSet.size,
      leads: d.leads,
      aqi: d.aqi,
    }));

  // Воронка
  const impressions =
    curAds.reduce((acc, r) => acc + (r.impressions || 0), 0) +
    curGsc.reduce((acc, r) => acc + (r.impressions || 0), 0);
  const clicks =
    curAds.reduce((acc, r) => acc + (r.clicks || 0), 0) +
    curGsc.reduce((acc, r) => acc + (r.clicks || 0), 0);

  // Каналы
  const channelMap = new Map<
    string,
    {
      channel: string;
      ordersSet: Set<string>;
      units: number;
      revenueKgs: number;
      grossProfitKgs: number;
      adSpendKgs: number;
      leads: number;
    }
  >();
  const ensureChannel = (ch: string) => {
    const key = ch || "direct";
    let entry = channelMap.get(key);
    if (!entry) {
      entry = {
        channel: key,
        ordersSet: new Set<string>(),
        units: 0,
        revenueKgs: 0,
        grossProfitKgs: 0,
        adSpendKgs: 0,
        leads: 0,
      };
      channelMap.set(key, entry);
    }
    return entry;
  };

  for (const s of curSales) {
    if (s.status !== "completed") continue;
    const entry = ensureChannel(s.channel);
    entry.ordersSet.add(s.orderGroupId);
    entry.units += s.quantity || 0;
    entry.revenueKgs += Number(s.totalRevenueKgs) || 0;
    entry.grossProfitKgs += Number(s.netProfitKgs) || 0;
  }
  for (const l of curLeads) {
    ensureChannel(l.sourceChannel).leads += 1;
  }
  for (const a of curAds) {
    ensureChannel(a.platform).adSpendKgs += Number(a.spendKgs) || 0;
  }

  const channels = Array.from(channelMap.values())
    .map((c) => {
      const orders = c.ordersSet.size;
      const roi = computeMarketingRoi({
        revenueKgs: c.revenueKgs,
        grossProfitKgs: c.grossProfitKgs,
        adSpendKgs: c.adSpendKgs,
        orders,
      });
      return {
        channel: c.channel,
        label: formatChannelLabel(c.channel),
        orders,
        units: c.units,
        leads: c.leads,
        revenueKgs: round2(c.revenueKgs),
        grossProfitKgs: round2(c.grossProfitKgs),
        adSpendKgs: round2(c.adSpendKgs),
        netProfitKgs: roi.netProfitAfterAdsKgs,
        cacKgs: roi.cacKgs,
        roas: roi.roas,
        romiPct: roi.romiPct,
      };
    })
    .sort((a, b) => b.revenueKgs - a.revenueKgs);

  // Топ SKU
  const skuMap = new Map<
    string,
    { sku: string; productName: string; units: number; revenueKgs: number; profitKgs: number }
  >();
  for (const s of curSales) {
    if (s.status !== "completed") continue;
    const prev = skuMap.get(s.sku) ?? {
      sku: s.sku,
      productName: s.productName,
      units: 0,
      revenueKgs: 0,
      profitKgs: 0,
    };
    prev.units += s.quantity || 0;
    prev.revenueKgs += Number(s.totalRevenueKgs) || 0;
    prev.profitKgs += Number(s.netProfitKgs) || 0;
    skuMap.set(s.sku, prev);
  }
  const topSkus = Array.from(skuMap.values())
    .map((item) => ({
      ...item,
      revenueKgs: round2(item.revenueKgs),
      profitKgs: round2(item.profitKgs),
      marginPct: item.revenueKgs > 0 ? Math.round((item.profitKgs / item.revenueKgs) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.revenueKgs - a.revenueKgs);

  const hasData =
    curSales.length > 0 ||
    curLeads.length > 0 ||
    curAds.length > 0 ||
    curGa4.length > 0 ||
    curGsc.length > 0 ||
    webPageviews > 0;

  return NextResponse.json({
    ok: true,
    dbConfigured: true,
    isDemo,
    range,
    hasData,
    kpis: {
      revenueKgs: curOrderAgg.revenueKgs,
      revenueDeltaPct: computeDeltaPct(curOrderAgg.revenueKgs, prevOrderAgg.revenueKgs),
      netProfitAfterAdsKgs: curRoi.netProfitAfterAdsKgs,
      netProfitDeltaPct: computeDeltaPct(curRoi.netProfitAfterAdsKgs, prevRoi.netProfitAfterAdsKgs),
      marginPct: curOrderAgg.marginPct,
      orders: curOrderAgg.orders,
      ordersDeltaPct: computeDeltaPct(curOrderAgg.orders, prevOrderAgg.orders),
      unitsSold: curOrderAgg.unitsSold,
      avgOrderValueKgs: curOrderAgg.avgOrderValueKgs,
      leads: curLeads.length,
      leadsDeltaPct: computeDeltaPct(curLeads.length, prevLeads.length),
      adSpendKgs: curAdSpendKgs,
      adSpendUsd: curAdSpendUsd,
      adSpendDeltaPct: computeDeltaPct(curAdSpendKgs, prevAdSpendKgs),
      romiPct: curRoi.romiPct,
      roas: curRoi.roas,
      cacKgs: curRoi.cacKgs,
      visits: visitsTotal,
      avgAqi,
    },
    dailySeries,
    funnel: {
      impressions,
      clicks,
      visits: visitsTotal,
      leads: curLeads.length,
      orders: curOrderAgg.orders,
    },
    channels,
    topSkus,
    latestAiReport: latestReportRows[0] ?? null,
  });
}
