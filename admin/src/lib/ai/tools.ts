import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { getDb, isDbConfigured } from "@/db";
import {
  adMetricsDaily,
  appSettings,
  aqiDaily,
  ga4Daily,
  gscDaily,
  leads,
  sales,
  vercelSnapshots,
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

export interface ToolContext {
  defaultFrom: string;
  defaultTo: string;
  isDemo: boolean;
}

export interface AiToolDeclaration {
  type: "function";
  name: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, { type: string; description: string }>;
    required?: string[];
  };
}

export const AI_TOOL_DECLARATIONS: AiToolDeclaration[] = [
  {
    type: "function",
    name: "get_kpi_summary",
    description:
      "Возвращает сводные KPI за период (выручка, чистая прибыль после рекламы, маржа, заказы, средний чек, лиды, расходы рекламы, ROMI, ROAS, CAC, визиты, средний AQI) и сравнение с предыдущим периодом.",
    parameters: {
      type: "object",
      properties: {
        from: { type: "string", description: "Дата начала YYYY-MM-DD (по умолчанию текущий период)" },
        to: { type: "string", description: "Дата конца YYYY-MM-DD (по умолчанию текущий период)" },
      },
    },
  },
  {
    type: "function",
    name: "get_daily_funnel",
    description:
      "Возвращает дневную динамику: заказы, выручка, валовая и чистая прибыль, расход рекламы, лиды, сессии/визиты и уровень смога AQI Бишкека по дням.",
    parameters: {
      type: "object",
      properties: {
        from: { type: "string", description: "Дата начала YYYY-MM-DD" },
        to: { type: "string", description: "Дата конца YYYY-MM-DD" },
      },
    },
  },
  {
    type: "function",
    name: "get_channel_romi",
    description:
      "Возвращает эффективность по всем каналам привлечения (meta_ads, instagram_organic, whatsapp, lalafo, google_seo, direct, blogger): заказы, лиды, выручка, расход, CAC, ROAS, ROMI%.",
    parameters: {
      type: "object",
      properties: {
        from: { type: "string", description: "Дата начала YYYY-MM-DD" },
        to: { type: "string", description: "Дата конца YYYY-MM-DD" },
      },
    },
  },
  {
    type: "function",
    name: "get_meta_campaigns",
    description:
      "Возвращает детализацию кампаний и объявлений Meta Ads: расход USD/KGS, показы, клики, CTR, CPC, лиды, переписки, CPL в сомах и флаг срабатывания стоп-лосса.",
    parameters: {
      type: "object",
      properties: {
        from: { type: "string", description: "Дата начала YYYY-MM-DD" },
        to: { type: "string", description: "Дата конца YYYY-MM-DD" },
      },
    },
  },
  {
    type: "function",
    name: "get_sku_unit_economics",
    description:
      "Возвращает продажи, количество, средний чек, себестоимость, доставку, прибыль и маржу % по каждому SKU (Compact, Sense, Pro X, комплекты Плюс и фильтры).",
    parameters: {
      type: "object",
      properties: {
        from: { type: "string", description: "Дата начала YYYY-MM-DD" },
        to: { type: "string", description: "Дата конца YYYY-MM-DD" },
      },
    },
  },
  {
    type: "function",
    name: "get_seo_opportunities",
    description:
      "Возвращает топ поисковых запросов из Google Search Console и список SEO-точек роста (запросы на позициях 4-20 с высокими показами и низким CTR).",
    parameters: {
      type: "object",
      properties: {
        from: { type: "string", description: "Дата начала YYYY-MM-DD" },
        to: { type: "string", description: "Дата конца YYYY-MM-DD" },
        limit: { type: "number", description: "Максимум строк (по умолчанию 25)" },
      },
    },
  },
  {
    type: "function",
    name: "get_ga4_funnel",
    description:
      "Возвращает трафик GA4 по source/medium и воронку событий сайта (sessions, view_item, add_to_cart, quiz_complete, generate_lead, whatsapp_click, phone_click).",
    parameters: {
      type: "object",
      properties: {
        from: { type: "string", description: "Дата начала YYYY-MM-DD" },
        to: { type: "string", description: "Дата конца YYYY-MM-DD" },
      },
    },
  },
  {
    type: "function",
    name: "get_site_health",
    description:
      "Возвращает последние деплои витрины Vercel, ошибки сборки, средние Core Web Vitals (LCP, CLS, INP) и просмотры страниц.",
    parameters: {
      type: "object",
      properties: {
        from: { type: "string", description: "Дата начала YYYY-MM-DD" },
        to: { type: "string", description: "Дата конца YYYY-MM-DD" },
      },
    },
  },
  {
    type: "function",
    name: "get_leads_pipeline",
    description:
      "Возвращает воронку статусов лидов (new, contacted, won, lost), распределение по источникам и незакрытые заявки.",
    parameters: {
      type: "object",
      properties: {
        from: { type: "string", description: "Дата начала YYYY-MM-DD" },
        to: { type: "string", description: "Дата конца YYYY-MM-DD" },
      },
    },
  },
];

export async function executeAiTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolContext,
): Promise<Record<string, unknown>> {
  if (!isDbConfigured()) {
    return { error: "База данных Neon не подключена (DATABASE_URL не задан)." };
  }

  const range = resolveDateRange(
    typeof args.from === "string" ? args.from : ctx.defaultFrom,
    typeof args.to === "string" ? args.to : ctx.defaultTo,
  );
  const db = getDb();
  const isDemo = ctx.isDemo;

  if (name === "get_kpi_summary") {
    const [curSales, prevSales, curLeads, prevLeads, curAds, prevAds, curGa4, webCnt, curAqi] = await Promise.all([
      db.select().from(sales).where(and(eq(sales.isDemo, isDemo), gte(sales.saleDate, range.from), lte(sales.saleDate, range.to))),
      db.select().from(sales).where(and(eq(sales.isDemo, isDemo), gte(sales.saleDate, range.prevFrom), lte(sales.saleDate, range.prevTo))),
      db.select().from(leads).where(and(eq(leads.isDemo, isDemo), gte(leads.leadDate, range.from), lte(leads.leadDate, range.to))),
      db.select().from(leads).where(and(eq(leads.isDemo, isDemo), gte(leads.leadDate, range.prevFrom), lte(leads.leadDate, range.prevTo))),
      db.select().from(adMetricsDaily).where(and(eq(adMetricsDaily.isDemo, isDemo), gte(adMetricsDaily.metricDate, range.from), lte(adMetricsDaily.metricDate, range.to))),
      db.select().from(adMetricsDaily).where(and(eq(adMetricsDaily.isDemo, isDemo), gte(adMetricsDaily.metricDate, range.prevFrom), lte(adMetricsDaily.metricDate, range.prevTo))),
      db.select().from(ga4Daily).where(and(eq(ga4Daily.isDemo, isDemo), gte(ga4Daily.metricDate, range.from), lte(ga4Daily.metricDate, range.to))),
      db.select({ pv: sql<number>`count(*) filter (where ${webEvents.eventType} = 'pageview')::int` }).from(webEvents).where(and(eq(webEvents.isDemo, isDemo), gte(webEvents.eventDate, range.from), lte(webEvents.eventDate, range.to))),
      db.select().from(aqiDaily).where(and(eq(aqiDaily.isDemo, isDemo), gte(aqiDaily.metricDate, range.from), lte(aqiDaily.metricDate, range.to))),
    ]);

    const curAgg = aggregateSalesOrders(curSales);
    const prevAgg = aggregateSalesOrders(prevSales);
    const adSpendKgs = round2(curAds.reduce((s, r) => s + (Number(r.spendKgs) || 0), 0));
    const adSpendUsd = round2(curAds.reduce((s, r) => s + (Number(r.spendUsd) || 0), 0));
    const prevAdSpendKgs = round2(prevAds.reduce((s, r) => s + (Number(r.spendKgs) || 0), 0));
    const roi = computeMarketingRoi({
      revenueKgs: curAgg.revenueKgs,
      grossProfitKgs: curAgg.grossProfitKgs,
      adSpendKgs,
      orders: curAgg.orders,
    });
    const ga4Sessions = curGa4.reduce((s, r) => s + (r.sessions || 0), 0);
    const webViews = webCnt[0]?.pv ?? 0;
    const avgAqi =
      curAqi.length > 0
        ? Math.round(curAqi.reduce((s, r) => s + r.usAqiMedian, 0) / curAqi.length)
        : null;

    return {
      period: { from: range.from, to: range.to, days: range.days, isDemo },
      revenue_kgs: curAgg.revenueKgs,
      revenue_delta_pct: computeDeltaPct(curAgg.revenueKgs, prevAgg.revenueKgs),
      gross_profit_kgs: curAgg.grossProfitKgs,
      net_profit_after_ads_kgs: roi.netProfitAfterAdsKgs,
      margin_pct: curAgg.marginPct,
      orders: curAgg.orders,
      orders_delta_pct: computeDeltaPct(curAgg.orders, prevAgg.orders),
      units_sold: curAgg.unitsSold,
      avg_order_value_kgs: curAgg.avgOrderValueKgs,
      leads_total: curLeads.length,
      leads_delta_pct: computeDeltaPct(curLeads.length, prevLeads.length),
      ad_spend_kgs: adSpendKgs,
      ad_spend_usd: adSpendUsd,
      ad_spend_delta_pct: computeDeltaPct(adSpendKgs, prevAdSpendKgs),
      cac_kgs: roi.cacKgs,
      roas: roi.roas,
      romi_pct: roi.romiPct,
      visits: ga4Sessions > 0 ? ga4Sessions : webViews,
      avg_aqi_bishkek: avgAqi,
    };
  }

  if (name === "get_daily_funnel") {
    const [sRows, lRows, aRows, g4Rows, aqRows] = await Promise.all([
      db.select().from(sales).where(and(eq(sales.isDemo, isDemo), gte(sales.saleDate, range.from), lte(sales.saleDate, range.to))),
      db.select().from(leads).where(and(eq(leads.isDemo, isDemo), gte(leads.leadDate, range.from), lte(leads.leadDate, range.to))),
      db.select().from(adMetricsDaily).where(and(eq(adMetricsDaily.isDemo, isDemo), gte(adMetricsDaily.metricDate, range.from), lte(adMetricsDaily.metricDate, range.to))),
      db.select().from(ga4Daily).where(and(eq(ga4Daily.isDemo, isDemo), gte(ga4Daily.metricDate, range.from), lte(ga4Daily.metricDate, range.to))),
      db.select().from(aqiDaily).where(and(eq(aqiDaily.isDemo, isDemo), gte(aqiDaily.metricDate, range.from), lte(aqiDaily.metricDate, range.to))),
    ]);

    const dayMap = new Map<
      string,
      {
        date: string;
        ordersSet: Set<string>;
        revenueKgs: number;
        grossProfitKgs: number;
        adSpendKgs: number;
        leads: number;
        sessions: number;
        aqi: number | null;
      }
    >();
    const ensure = (d: string) => {
      let item = dayMap.get(d);
      if (!item) {
        item = { date: d, ordersSet: new Set(), revenueKgs: 0, grossProfitKgs: 0, adSpendKgs: 0, leads: 0, sessions: 0, aqi: null };
        dayMap.set(d, item);
      }
      return item;
    };

    for (const s of sRows) {
      if (s.status !== "completed") continue;
      const d = ensure(s.saleDate);
      d.ordersSet.add(s.orderGroupId);
      d.revenueKgs += Number(s.totalRevenueKgs) || 0;
      d.grossProfitKgs += Number(s.netProfitKgs) || 0;
    }
    for (const l of lRows) ensure(l.leadDate).leads += 1;
    for (const a of aRows) ensure(a.metricDate).adSpendKgs += Number(a.spendKgs) || 0;
    for (const g of g4Rows) ensure(g.metricDate).sessions += g.sessions || 0;
    for (const aq of aqRows) ensure(aq.metricDate).aqi = aq.usAqiMedian;

    return {
      period: { from: range.from, to: range.to },
      days: Array.from(dayMap.values())
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((d) => ({
          date: d.date,
          orders: d.ordersSet.size,
          revenue_kgs: round2(d.revenueKgs),
          ad_spend_kgs: round2(d.adSpendKgs),
          net_profit_kgs: round2(d.grossProfitKgs - d.adSpendKgs),
          leads: d.leads,
          sessions: d.sessions,
          aqi: d.aqi,
        })),
    };
  }

  if (name === "get_channel_romi") {
    const [sRows, lRows, aRows] = await Promise.all([
      db.select().from(sales).where(and(eq(sales.isDemo, isDemo), gte(sales.saleDate, range.from), lte(sales.saleDate, range.to))),
      db.select().from(leads).where(and(eq(leads.isDemo, isDemo), gte(leads.leadDate, range.from), lte(leads.leadDate, range.to))),
      db.select().from(adMetricsDaily).where(and(eq(adMetricsDaily.isDemo, isDemo), gte(adMetricsDaily.metricDate, range.from), lte(adMetricsDaily.metricDate, range.to))),
    ]);

    const chMap = new Map<
      string,
      { channel: string; ordersSet: Set<string>; revenueKgs: number; grossProfitKgs: number; adSpendKgs: number; leads: number }
    >();
    const ensure = (ch: string) => {
      const k = ch || "direct";
      let item = chMap.get(k);
      if (!item) {
        item = { channel: k, ordersSet: new Set(), revenueKgs: 0, grossProfitKgs: 0, adSpendKgs: 0, leads: 0 };
        chMap.set(k, item);
      }
      return item;
    };

    for (const s of sRows) {
      if (s.status !== "completed") continue;
      const c = ensure(s.channel);
      c.ordersSet.add(s.orderGroupId);
      c.revenueKgs += Number(s.totalRevenueKgs) || 0;
      c.grossProfitKgs += Number(s.netProfitKgs) || 0;
    }
    for (const l of lRows) ensure(l.sourceChannel).leads += 1;
    for (const a of aRows) ensure(a.platform).adSpendKgs += Number(a.spendKgs) || 0;

    return {
      period: { from: range.from, to: range.to },
      channels: Array.from(chMap.values()).map((c) => {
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
          leads: c.leads,
          revenue_kgs: round2(c.revenueKgs),
          ad_spend_kgs: round2(c.adSpendKgs),
          net_profit_kgs: roi.netProfitAfterAdsKgs,
          cac_kgs: roi.cacKgs,
          roas: roi.roas,
          romi_pct: roi.romiPct,
        };
      }),
    };
  }

  if (name === "get_meta_campaigns") {
    const [rows, stRows] = await Promise.all([
      db
        .select()
        .from(adMetricsDaily)
        .where(
          and(
            eq(adMetricsDaily.isDemo, isDemo),
            eq(adMetricsDaily.platform, "meta_ads"),
            gte(adMetricsDaily.metricDate, range.from),
            lte(adMetricsDaily.metricDate, range.to),
          ),
        ),
      db.select().from(appSettings).where(eq(appSettings.key, "cpl_stop_loss_kgs")).limit(1),
    ]);
    const stopLossKgs = Number(stRows[0]?.valueJson) || 160;
    const map = new Map<
      string,
      { campaignName: string; adName: string; spendUsd: number; spendKgs: number; impressions: number; clicks: number; leads: number }
    >();

    for (const r of rows) {
      const k = `${r.campaignId}|${r.adName}`;
      const c = map.get(k) ?? {
        campaignName: r.campaignName,
        adName: r.adName,
        spendUsd: 0,
        spendKgs: 0,
        impressions: 0,
        clicks: 0,
        leads: 0,
      };
      c.spendUsd += Number(r.spendUsd) || 0;
      c.spendKgs += Number(r.spendKgs) || 0;
      c.impressions += r.impressions || 0;
      c.clicks += r.clicks || 0;
      c.leads += (r.leadsCount || 0) + (r.messagingStarted || 0);
      map.set(k, c);
    }

    return {
      stop_loss_threshold_kgs: stopLossKgs,
      campaigns: Array.from(map.values())
        .map((c) => {
          const cpl = c.leads > 0 ? round2(c.spendKgs / c.leads) : null;
          return {
            campaign_name: c.campaignName,
            ad_name: c.adName,
            spend_usd: round2(c.spendUsd),
            spend_kgs: round2(c.spendKgs),
            impressions: c.impressions,
            clicks: c.clicks,
            ctr_pct: c.impressions > 0 ? Math.round((c.clicks / c.impressions) * 10000) / 100 : 0,
            leads: c.leads,
            cpl_kgs: cpl,
            stop_loss: (cpl !== null && cpl > stopLossKgs) || (c.leads === 0 && c.spendKgs >= stopLossKgs * 3),
          };
        })
        .sort((a, b) => b.spend_kgs - a.spend_kgs),
    };
  }

  if (name === "get_sku_unit_economics") {
    const sRows = await db
      .select()
      .from(sales)
      .where(and(eq(sales.isDemo, isDemo), gte(sales.saleDate, range.from), lte(sales.saleDate, range.to)));

    const skuMap = new Map<
      string,
      { sku: string; productName: string; units: number; revenueKgs: number; cogsKgs: number; deliveryKgs: number; profitKgs: number }
    >();
    for (const s of sRows) {
      if (s.status !== "completed") continue;
      const item = skuMap.get(s.sku) ?? {
        sku: s.sku,
        productName: s.productName,
        units: 0,
        revenueKgs: 0,
        cogsKgs: 0,
        deliveryKgs: 0,
        profitKgs: 0,
      };
      item.units += s.quantity || 0;
      item.revenueKgs += Number(s.totalRevenueKgs) || 0;
      item.cogsKgs += (Number(s.unitCogsKgs) || 0) * (s.quantity || 0);
      item.deliveryKgs += (Number(s.deliveryCostKgs) || 0) + (Number(s.otherCostKgs) || 0);
      item.profitKgs += Number(s.netProfitKgs) || 0;
      skuMap.set(s.sku, item);
    }

    return {
      skus: Array.from(skuMap.values())
        .map((s) => ({
          sku: s.sku,
          product_name: s.productName,
          units_sold: s.units,
          revenue_kgs: round2(s.revenueKgs),
          cogs_kgs: round2(s.cogsKgs),
          delivery_kgs: round2(s.deliveryKgs),
          gross_profit_kgs: round2(s.profitKgs),
          margin_pct: s.revenueKgs > 0 ? Math.round((s.profitKgs / s.revenueKgs) * 1000) / 10 : 0,
        }))
        .sort((a, b) => b.revenue_kgs - a.revenue_kgs),
    };
  }

  if (name === "get_seo_opportunities") {
    const limit = Math.min(50, Math.max(5, Number(args.limit) || 25));
    const gscRows = await db
      .select()
      .from(gscDaily)
      .where(and(eq(gscDaily.isDemo, isDemo), gte(gscDaily.metricDate, range.from), lte(gscDaily.metricDate, range.to)));

    const qMap = new Map<string, { query: string; page: string; clicks: number; impressions: number; posSum: number }>();
    for (const r of gscRows) {
      const k = `${r.query}|${r.page}`;
      const q = qMap.get(k) ?? { query: r.query, page: r.page, clicks: 0, impressions: 0, posSum: 0 };
      q.clicks += r.clicks || 0;
      q.impressions += r.impressions || 0;
      q.posSum += (Number(r.position) || 0) * Math.max(1, r.impressions || 0);
      qMap.set(k, q);
    }

    const allQueries = Array.from(qMap.values())
      .map((q) => ({
        query: q.query,
        page: q.page,
        clicks: q.clicks,
        impressions: q.impressions,
        ctr_pct: q.impressions > 0 ? Math.round((q.clicks / q.impressions) * 10000) / 100 : 0,
        avg_position: Math.round((q.posSum / Math.max(1, q.impressions)) * 10) / 10,
      }))
      .sort((a, b) => b.impressions - a.impressions);

    const opportunities = allQueries.filter(
      (q) => q.impressions >= 30 && q.avg_position >= 4 && q.avg_position <= 20 && q.ctr_pct < 5,
    );

    return {
      top_queries: allQueries.slice(0, limit),
      quick_win_opportunities: opportunities.slice(0, limit),
    };
  }

  if (name === "get_ga4_funnel") {
    const gaRows = await db
      .select()
      .from(ga4Daily)
      .where(and(eq(ga4Daily.isDemo, isDemo), gte(ga4Daily.metricDate, range.from), lte(ga4Daily.metricDate, range.to)));

    const totals = {
      sessions: 0,
      users: 0,
      view_item: 0,
      add_to_cart: 0,
      quiz_complete: 0,
      generate_lead: 0,
      whatsapp_click: 0,
      phone_click: 0,
    };
    const bySource = new Map<string, { sourceMedium: string; sessions: number; leads: number; wa: number }>();

    for (const r of gaRows) {
      totals.sessions += r.sessions || 0;
      totals.users += r.users || 0;
      totals.view_item += r.viewItem || 0;
      totals.add_to_cart += r.addToCart || 0;
      totals.quiz_complete += r.quizComplete || 0;
      totals.generate_lead += r.generateLead || 0;
      totals.whatsapp_click += r.whatsappClick || 0;
      totals.phone_click += r.phoneClick || 0;

      const s = bySource.get(r.sourceMedium) ?? { sourceMedium: r.sourceMedium, sessions: 0, leads: 0, wa: 0 };
      s.sessions += r.sessions || 0;
      s.leads += r.generateLead || 0;
      s.wa += r.whatsappClick || 0;
      bySource.set(r.sourceMedium, s);
    }

    return {
      totals,
      sources: Array.from(bySource.values()).sort((a, b) => b.sessions - a.sessions).slice(0, 15),
    };
  }

  if (name === "get_site_health") {
    const [deployments, vitalsRows] = await Promise.all([
      db.select().from(vercelSnapshots).where(eq(vercelSnapshots.isDemo, isDemo)).orderBy(desc(vercelSnapshots.snapshotDate)).limit(10),
      db
        .select({
          pageviews: sql<number>`count(*) filter (where ${webEvents.eventType} = 'pageview')::int`,
          avgLcpMs: sql<number | null>`round(avg(${webEvents.lcpMs}))::int`,
          avgCls: sql<string | null>`round(avg(${webEvents.cls}), 4)::text`,
          avgInpMs: sql<number | null>`round(avg(${webEvents.inpMs}))::int`,
        })
        .from(webEvents)
        .where(and(eq(webEvents.isDemo, isDemo), gte(webEvents.eventDate, range.from), lte(webEvents.eventDate, range.to))),
    ]);

    return {
      vitals: vitalsRows[0] ?? null,
      recent_deployments: deployments.map((d) => ({
        date: d.snapshotDate,
        state: d.state,
        commit: d.commitMessage,
        build_ms: d.buildDurationMs,
        errors: d.errorCount,
      })),
    };
  }

  if (name === "get_leads_pipeline") {
    const lRows = await db
      .select()
      .from(leads)
      .where(and(eq(leads.isDemo, isDemo), gte(leads.leadDate, range.from), lte(leads.leadDate, range.to)))
      .orderBy(desc(leads.leadDate));

    const byStatus: Record<string, number> = { new: 0, contacted: 0, won: 0, lost: 0 };
    const byChannel: Record<string, number> = {};
    for (const l of lRows) {
      byStatus[l.status] = (byStatus[l.status] || 0) + 1;
      byChannel[l.sourceChannel] = (byChannel[l.sourceChannel] || 0) + 1;
    }

    return {
      total_leads: lRows.length,
      by_status: byStatus,
      by_channel: byChannel,
      open_leads: lRows
        .filter((l) => l.status === "new" || l.status === "contacted")
        .slice(0, 15)
        .map((l) => ({
          id: l.id,
          date: l.leadDate,
          channel: l.sourceChannel,
          model: l.modelName || l.sku,
          amount_kgs: l.quotedAmountKgs,
          status: l.status,
        })),
    };
  }

  return { error: `Неизвестный инструмент: ${name}` };
}
