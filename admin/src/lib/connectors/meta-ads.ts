import { sql } from "drizzle-orm";
import { getDb, isDbConfigured } from "@/db";
import { adMetricsDaily } from "@/db/schema";
import { round2 } from "@/lib/analytics/metrics";
import { fetchWithTimeout, getCurrentFxRate, type SyncDateRange, type SyncResult } from "./types";

export interface RawMetaInsightRow {
  date_start?: string;
  campaign_id?: string;
  campaign_name?: string;
  adset_name?: string;
  ad_name?: string;
  spend?: string | number;
  impressions?: string | number;
  reach?: string | number;
  clicks?: string | number;
  ctr?: string | number;
  cpc?: string | number;
  cpm?: string | number;
  actions?: Array<{ action_type?: string; value?: string | number }>;
}

const LEAD_ACTION_TYPES = new Set([
  "lead",
  "onsite_web_lead",
  "offsite_conversion.fb_pixel_lead",
  "onsite_conversion.lead_grouped",
]);

const MSG_ACTION_TYPES = new Set([
  "onsite_conversion.messaging_conversation_started_7d",
  "onsite_conversion.total_messaging_connection",
]);

const PURCHASE_ACTION_TYPES = new Set([
  "purchase",
  "offsite_conversion.fb_pixel_purchase",
  "omni_purchase",
]);

export function normalizeMetaAccountId(raw: string | undefined): string {
  const cleaned = String(raw || "").trim();
  if (!cleaned) return "";
  return cleaned.startsWith("act_") ? cleaned : `act_${cleaned}`;
}

export function normalizeMetaInsightsRow(row: RawMetaInsightRow, fxRate: number) {
  const spendUsd = Math.max(0, Number(row.spend) || 0);
  const safeFx = fxRate > 0 ? fxRate : 87.5;
  const spendKgs = round2(spendUsd * safeFx);

  let leadsCount = 0;
  let messagingStarted = 0;
  let purchasesReported = 0;

  for (const action of row.actions || []) {
    const t = String(action.action_type || "");
    const val = Math.round(Number(action.value) || 0);
    if (LEAD_ACTION_TYPES.has(t)) leadsCount += val;
    else if (MSG_ACTION_TYPES.has(t)) messagingStarted += val;
    else if (PURCHASE_ACTION_TYPES.has(t)) purchasesReported += val;
  }

  return {
    metricDate: String(row.date_start || "").slice(0, 10),
    platform: "meta_ads" as const,
    campaignId: String(row.campaign_id || "").trim(),
    campaignName: String(row.campaign_name || "").trim() || "Без названия",
    adsetName: String(row.adset_name || "").trim(),
    adName: String(row.ad_name || "").trim() || "Объявление",
    spendUsd: spendUsd.toFixed(4),
    fxRateUsed: safeFx.toFixed(4),
    spendKgs: spendKgs.toFixed(2),
    impressions: Math.max(0, Math.round(Number(row.impressions) || 0)),
    reach: Math.max(0, Math.round(Number(row.reach) || 0)),
    clicks: Math.max(0, Math.round(Number(row.clicks) || 0)),
    ctr: (Number(row.ctr) || 0).toFixed(4),
    cpcUsd: (Number(row.cpc) || 0).toFixed(4),
    cpmUsd: (Number(row.cpm) || 0).toFixed(4),
    leadsCount,
    messagingStarted,
    purchasesReported,
    rawJson: row as unknown as Record<string, unknown>,
    isDemo: false,
  };
}

export async function testMetaAdsConnection(): Promise<{ ok: boolean; message: string }> {
  const token = String(process.env.META_ACCESS_TOKEN || "").trim();
  const accountId = normalizeMetaAccountId(process.env.META_AD_ACCOUNT_ID);
  if (!token || !accountId) {
    return { ok: false, message: "Не заданы META_ACCESS_TOKEN или META_AD_ACCOUNT_ID" };
  }
  const url = `https://graph.facebook.com/v22.0/${encodeURIComponent(accountId)}?fields=name,currency,account_status&access_token=${encodeURIComponent(token)}`;
  const res = await fetchWithTimeout(url, {}, 12_000);
  const json = (await res.json()) as { name?: string; currency?: string; error?: { message?: string } };
  if (!res.ok || json.error) {
    return { ok: false, message: json.error?.message || `Meta API HTTP ${res.status}` };
  }
  return { ok: true, message: `Подключён кабинет «${json.name || accountId}» (${json.currency || "USD"})` };
}

export async function syncMetaAds(range: SyncDateRange): Promise<SyncResult> {
  const started = Date.now();
  const token = String(process.env.META_ACCESS_TOKEN || "").trim();
  const accountId = normalizeMetaAccountId(process.env.META_AD_ACCOUNT_ID);

  if (!token || !accountId) {
    return {
      platform: "meta_ads",
      status: "skipped",
      rowsUpserted: 0,
      durationMs: Date.now() - started,
      message: "META_ACCESS_TOKEN / META_AD_ACCOUNT_ID не заданы",
    };
  }
  if (!isDbConfigured()) {
    return {
      platform: "meta_ads",
      status: "skipped",
      rowsUpserted: 0,
      durationMs: Date.now() - started,
      message: "DATABASE_URL не настроен",
    };
  }

  try {
    const fxRate = await getCurrentFxRate();
    const fields =
      "date_start,campaign_id,campaign_name,adset_name,ad_name,spend,impressions,reach,clicks,ctr,cpc,cpm,actions";
    const timeRange = JSON.stringify({ since: range.from, until: range.to });
    let nextUrl: string | null =
      `https://graph.facebook.com/v22.0/${encodeURIComponent(accountId)}/insights` +
      `?level=ad&time_increment=1&limit=250&fields=${encodeURIComponent(fields)}` +
      `&time_range=${encodeURIComponent(timeRange)}&access_token=${encodeURIComponent(token)}`;

    const allRows: RawMetaInsightRow[] = [];
    for (let page = 0; page < 10 && nextUrl; page++) {
      const res = await fetchWithTimeout(nextUrl, {}, 15_000);
      const json = (await res.json()) as {
        data?: RawMetaInsightRow[];
        paging?: { next?: string };
        error?: { message?: string };
      };
      if (!res.ok || json.error) {
        throw new Error(json.error?.message || `Meta API HTTP ${res.status}`);
      }
      if (Array.isArray(json.data)) {
        allRows.push(...json.data);
      }
      nextUrl = json.paging?.next || null;
    }

    const db = getDb();
    let upserted = 0;

    for (const raw of allRows) {
      const row = normalizeMetaInsightsRow(raw, fxRate);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(row.metricDate)) continue;

      await db
        .insert(adMetricsDaily)
        .values(row)
        .onConflictDoUpdate({
          target: [
            adMetricsDaily.metricDate,
            adMetricsDaily.platform,
            adMetricsDaily.campaignId,
            adMetricsDaily.adName,
            adMetricsDaily.isDemo,
          ],
          set: {
            campaignName: row.campaignName,
            adsetName: row.adsetName,
            spendUsd: row.spendUsd,
            // Сохраняем исторический курс fx_rate_used, зафиксированный при первой записи этой даты
            fxRateUsed: sql`COALESCE(${adMetricsDaily.fxRateUsed}, excluded.fx_rate_used)`,
            spendKgs: sql`ROUND(excluded.spend_usd * COALESCE(${adMetricsDaily.fxRateUsed}, excluded.fx_rate_used), 2)`,
            impressions: row.impressions,
            reach: row.reach,
            clicks: row.clicks,
            ctr: row.ctr,
            cpcUsd: row.cpcUsd,
            cpmUsd: row.cpmUsd,
            leadsCount: row.leadsCount,
            messagingStarted: row.messagingStarted,
            purchasesReported: row.purchasesReported,
            rawJson: row.rawJson,
          },
        });
      upserted++;
    }

    return {
      platform: "meta_ads",
      status: "ok",
      rowsUpserted: upserted,
      durationMs: Date.now() - started,
      message: `Загружено ${upserted} строк Meta Ads (курс ${fxRate} сом/$)`,
    };
  } catch (err) {
    return {
      platform: "meta_ads",
      status: "error",
      rowsUpserted: 0,
      durationMs: Date.now() - started,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
