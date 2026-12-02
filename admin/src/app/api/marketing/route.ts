import { NextResponse, type NextRequest } from "next/server";
import { and, eq, gte, lte } from "drizzle-orm";
import { getDb, isDbConfigured } from "@/db";
import { adMetricsDaily, appSettings, ga4Daily } from "@/db/schema";
import { resolveDateRange, round2 } from "@/lib/analytics/metrics";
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
      meta: null,
      ga4: null,
      otherSpend: [],
    });
  }

  const db = getDb();
  const [adRows, ga4Rows, settingsRows] = await Promise.all([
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
      .from(ga4Daily)
      .where(
        and(eq(ga4Daily.isDemo, isDemo), gte(ga4Daily.metricDate, range.from), lte(ga4Daily.metricDate, range.to)),
      ),
    db.select().from(appSettings).where(eq(appSettings.key, "cpl_stop_loss_kgs")).limit(1),
  ]);

  const stopLossThreshold = Number(settingsRows[0]?.valueJson) || 160;

  const metaRows = adRows.filter((r) => r.platform === "meta_ads");
  const otherRows = adRows.filter((r) => r.platform !== "meta_ads");

  let metaSpendUsd = 0;
  let metaSpendKgs = 0;
  let metaImpressions = 0;
  let metaClicks = 0;
  let metaLeads = 0;

  const metaDailyMap = new Map<string, { date: string; spendKgs: number; spendUsd: number; leads: number; clicks: number }>();
  const campaignMap = new Map<
    string,
    {
      campaignId: string;
      campaignName: string;
      adName: string;
      spendUsd: number;
      spendKgs: number;
      impressions: number;
      reach: number;
      clicks: number;
      leadsCount: number;
      messagingStarted: number;
      purchasesReported: number;
    }
  >();

  for (const r of metaRows) {
    const sUsd = Number(r.spendUsd) || 0;
    const sKgs = Number(r.spendKgs) || 0;
    const leads = (r.leadsCount || 0) + (r.messagingStarted || 0);
    metaSpendUsd += sUsd;
    metaSpendKgs += sKgs;
    metaImpressions += r.impressions || 0;
    metaClicks += r.clicks || 0;
    metaLeads += leads;

    const d = metaDailyMap.get(r.metricDate) ?? {
      date: r.metricDate,
      spendKgs: 0,
      spendUsd: 0,
      leads: 0,
      clicks: 0,
    };
    d.spendKgs += sKgs;
    d.spendUsd += sUsd;
    d.leads += leads;
    d.clicks += r.clicks || 0;
    metaDailyMap.set(r.metricDate, d);

    const key = `${r.campaignId}|${r.adName}`;
    const c = campaignMap.get(key) ?? {
      campaignId: r.campaignId,
      campaignName: r.campaignName,
      adName: r.adName,
      spendUsd: 0,
      spendKgs: 0,
      impressions: 0,
      reach: 0,
      clicks: 0,
      leadsCount: 0,
      messagingStarted: 0,
      purchasesReported: 0,
    };
    c.spendUsd += sUsd;
    c.spendKgs += sKgs;
    c.impressions += r.impressions || 0;
    c.reach += r.reach || 0;
    c.clicks += r.clicks || 0;
    c.leadsCount += r.leadsCount || 0;
    c.messagingStarted += r.messagingStarted || 0;
    c.purchasesReported += r.purchasesReported || 0;
    campaignMap.set(key, c);
  }

  const campaigns = Array.from(campaignMap.values())
    .map((c) => {
      const totalLeads = c.leadsCount + c.messagingStarted;
      const cplKgs = totalLeads > 0 ? round2(c.spendKgs / totalLeads) : null;
      const ctrPct = c.impressions > 0 ? Math.round((c.clicks / c.impressions) * 10000) / 100 : 0;
      const cpcUsd = c.clicks > 0 ? Math.round((c.spendUsd / c.clicks) * 1000) / 1000 : 0;
      const stopLoss =
        (cplKgs !== null && cplKgs > stopLossThreshold) || (totalLeads === 0 && c.spendKgs >= stopLossThreshold * 3);
      return {
        ...c,
        spendUsd: round2(c.spendUsd),
        spendKgs: round2(c.spendKgs),
        totalLeads,
        cplKgs,
        ctrPct,
        cpcUsd,
        stopLoss,
      };
    })
    .sort((a, b) => b.spendKgs - a.spendKgs);

  // GA4 агрегация
  let sessions = 0;
  let users = 0;
  let engagedSessions = 0;
  let durationWeightedSum = 0;
  let pageviews = 0;
  let viewItem = 0;
  let addToCart = 0;
  let quizComplete = 0;
  let generateLead = 0;
  let whatsappClick = 0;
  let phoneClick = 0;

  const sourceMap = new Map<
    string,
    {
      sourceMedium: string;
      campaign: string;
      sessions: number;
      users: number;
      viewItem: number;
      addToCart: number;
      generateLead: number;
      whatsappClick: number;
    }
  >();

  for (const r of ga4Rows) {
    const s = r.sessions || 0;
    sessions += s;
    users += r.users || 0;
    engagedSessions += r.engagedSessions || 0;
    durationWeightedSum += (Number(r.avgSessionSec) || 0) * s;
    pageviews += r.pageviews || 0;
    viewItem += r.viewItem || 0;
    addToCart += r.addToCart || 0;
    quizComplete += r.quizComplete || 0;
    generateLead += r.generateLead || 0;
    whatsappClick += r.whatsappClick || 0;
    phoneClick += r.phoneClick || 0;

    const skey = `${r.sourceMedium}|${r.campaign}`;
    const entry = sourceMap.get(skey) ?? {
      sourceMedium: r.sourceMedium,
      campaign: r.campaign,
      sessions: 0,
      users: 0,
      viewItem: 0,
      addToCart: 0,
      generateLead: 0,
      whatsappClick: 0,
    };
    entry.sessions += s;
    entry.users += r.users || 0;
    entry.viewItem += r.viewItem || 0;
    entry.addToCart += r.addToCart || 0;
    entry.generateLead += r.generateLead || 0;
    entry.whatsappClick += r.whatsappClick || 0;
    sourceMap.set(skey, entry);
  }

  return NextResponse.json({
    ok: true,
    dbConfigured: true,
    range,
    stopLossThreshold,
    meta: {
      kpis: {
        spendUsd: round2(metaSpendUsd),
        spendKgs: round2(metaSpendKgs),
        impressions: metaImpressions,
        clicks: metaClicks,
        ctrPct: metaImpressions > 0 ? Math.round((metaClicks / metaImpressions) * 10000) / 100 : 0,
        cpcUsd: metaClicks > 0 ? Math.round((metaSpendUsd / metaClicks) * 1000) / 1000 : 0,
        leads: metaLeads,
        cplKgs: metaLeads > 0 ? round2(metaSpendKgs / metaLeads) : null,
      },
      dailySeries: Array.from(metaDailyMap.values())
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((d) => ({
          ...d,
          spendKgs: round2(d.spendKgs),
          spendUsd: round2(d.spendUsd),
        })),
      campaigns,
    },
    ga4: {
      kpis: {
        sessions,
        users,
        engagedSessions,
        engagementRatePct: sessions > 0 ? Math.round((engagedSessions / sessions) * 1000) / 10 : 0,
        avgSessionSec: sessions > 0 ? Math.round(durationWeightedSum / sessions) : 0,
        pageviews,
      },
      eventsFunnel: {
        sessions,
        viewItem,
        addToCart,
        quizComplete,
        generateLead,
        whatsappClick,
        phoneClick,
      },
      sources: Array.from(sourceMap.values()).sort((a, b) => b.sessions - a.sessions),
    },
    otherSpend: otherRows.sort((a, b) => b.metricDate.localeCompare(a.metricDate)),
  });
}
