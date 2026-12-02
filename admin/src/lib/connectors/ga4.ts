import { getDb, isDbConfigured } from "@/db";
import { ga4Daily } from "@/db/schema";
import { getGoogleAccessToken, parseServiceAccountJson } from "./google-auth";
import { fetchWithTimeout, type SyncDateRange, type SyncResult } from "./types";

const GA4_SCOPE = ["https://www.googleapis.com/auth/analytics.readonly"];

export interface Ga4ApiRow {
  dimensionValues?: Array<{ value?: string }>;
  metricValues?: Array<{ value?: string }>;
}

export function normalizeGa4PropertyId(raw: string | undefined): string {
  return String(raw || "").trim().replace(/^properties\//, "");
}

function formatGa4Date(yyyymmdd: string): string {
  const clean = String(yyyymmdd || "").trim();
  if (/^\d{8}$/.test(clean)) {
    return `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6, 8)}`;
  }
  return clean;
}

export function mergeGa4Reports(trafficRows: Ga4ApiRow[], eventRows: Ga4ApiRow[]) {
  const map = new Map<
    string,
    {
      metricDate: string;
      sourceMedium: string;
      campaign: string;
      sessions: number;
      users: number;
      newUsers: number;
      engagedSessions: number;
      avgSessionSec: string;
      pageviews: number;
      viewItem: number;
      addToCart: number;
      quizComplete: number;
      generateLead: number;
      whatsappClick: number;
      phoneClick: number;
      isDemo: boolean;
    }
  >();

  const ensureRow = (rawDate: string, sourceMedium: string, campaign: string) => {
    const metricDate = formatGa4Date(rawDate);
    const sm = sourceMedium || "(direct) / (none)";
    const cmp = campaign || "(not set)";
    const key = `${metricDate}|${sm}|${cmp}`;
    let entry = map.get(key);
    if (!entry) {
      entry = {
        metricDate,
        sourceMedium: sm,
        campaign: cmp,
        sessions: 0,
        users: 0,
        newUsers: 0,
        engagedSessions: 0,
        avgSessionSec: "0.00",
        pageviews: 0,
        viewItem: 0,
        addToCart: 0,
        quizComplete: 0,
        generateLead: 0,
        whatsappClick: 0,
        phoneClick: 0,
        isDemo: false,
      };
      map.set(key, entry);
    }
    return entry;
  };

  for (const r of trafficRows) {
    const dims = r.dimensionValues || [];
    const mets = r.metricValues || [];
    const entry = ensureRow(dims[0]?.value || "", dims[1]?.value || "", dims[2]?.value || "");
    entry.sessions += Math.round(Number(mets[0]?.value) || 0);
    entry.users += Math.round(Number(mets[1]?.value) || 0);
    entry.newUsers += Math.round(Number(mets[2]?.value) || 0);
    entry.engagedSessions += Math.round(Number(mets[3]?.value) || 0);
    entry.avgSessionSec = (Number(mets[4]?.value) || 0).toFixed(2);
    entry.pageviews += Math.round(Number(mets[5]?.value) || 0);
  }

  for (const r of eventRows) {
    const dims = r.dimensionValues || [];
    const mets = r.metricValues || [];
    const entry = ensureRow(dims[0]?.value || "", dims[1]?.value || "", dims[2]?.value || "");
    const eventName = String(dims[3]?.value || "");
    const count = Math.round(Number(mets[0]?.value) || 0);

    if (eventName === "view_item") entry.viewItem += count;
    else if (eventName === "add_to_cart") entry.addToCart += count;
    else if (eventName === "quiz_complete") entry.quizComplete += count;
    else if (eventName === "generate_lead") entry.generateLead += count;
    else if (eventName === "whatsapp_click") entry.whatsappClick += count;
    else if (eventName === "phone_click") entry.phoneClick += count;
  }

  return Array.from(map.values()).filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.metricDate));
}

async function runGa4Report(propertyId: string, accessToken: string, body: Record<string, unknown>) {
  const url = `https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(propertyId)}:runReport`;
  const res = await fetchWithTimeout(
    url,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    },
    15_000,
  );
  const json = (await res.json()) as { rows?: Ga4ApiRow[]; error?: { message?: string } };
  if (!res.ok || json.error) {
    throw new Error(json.error?.message || `GA4 API HTTP ${res.status}`);
  }
  return json.rows || [];
}

export async function testGa4Connection(): Promise<{ ok: boolean; message: string }> {
  const sa = parseServiceAccountJson(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
  const propertyId = normalizeGa4PropertyId(process.env.GA4_PROPERTY_ID);
  if (!sa || !propertyId) {
    return { ok: false, message: "Не заданы GOOGLE_SERVICE_ACCOUNT_JSON или GA4_PROPERTY_ID" };
  }
  const token = await getGoogleAccessToken(GA4_SCOPE);
  await runGa4Report(propertyId, token, {
    dateRanges: [{ startDate: "7daysAgo", endDate: "today" }],
    metrics: [{ name: "sessions" }],
    limit: 1,
  });
  return { ok: true, message: `GA4 Property ${propertyId} отвечает корректно` };
}

export async function syncGa4(range: SyncDateRange): Promise<SyncResult> {
  const started = Date.now();
  const sa = parseServiceAccountJson(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
  const propertyId = normalizeGa4PropertyId(process.env.GA4_PROPERTY_ID);

  if (!sa || !propertyId) {
    return {
      platform: "ga4",
      status: "skipped",
      rowsUpserted: 0,
      durationMs: Date.now() - started,
      message: "GOOGLE_SERVICE_ACCOUNT_JSON / GA4_PROPERTY_ID не заданы",
    };
  }
  if (!isDbConfigured()) {
    return {
      platform: "ga4",
      status: "skipped",
      rowsUpserted: 0,
      durationMs: Date.now() - started,
      message: "DATABASE_URL не настроен",
    };
  }

  try {
    const accessToken = await getGoogleAccessToken(GA4_SCOPE);
    const [trafficRows, eventRows] = await Promise.all([
      runGa4Report(propertyId, accessToken, {
        dateRanges: [{ startDate: range.from, endDate: range.to }],
        dimensions: [
          { name: "date" },
          { name: "sessionSourceMedium" },
          { name: "sessionCampaignName" },
        ],
        metrics: [
          { name: "sessions" },
          { name: "totalUsers" },
          { name: "newUsers" },
          { name: "engagedSessions" },
          { name: "averageSessionDuration" },
          { name: "screenPageViews" },
        ],
        limit: 10000,
      }),
      runGa4Report(propertyId, accessToken, {
        dateRanges: [{ startDate: range.from, endDate: range.to }],
        dimensions: [
          { name: "date" },
          { name: "sessionSourceMedium" },
          { name: "sessionCampaignName" },
          { name: "eventName" },
        ],
        metrics: [{ name: "eventCount" }],
        dimensionFilter: {
          filter: {
            fieldName: "eventName",
            inListFilter: {
              values: [
                "view_item",
                "add_to_cart",
                "quiz_complete",
                "generate_lead",
                "whatsapp_click",
                "phone_click",
              ],
            },
          },
        },
        limit: 10000,
      }),
    ]);

    const merged = mergeGa4Reports(trafficRows, eventRows);
    const db = getDb();
    let upserted = 0;

    for (const row of merged) {
      await db
        .insert(ga4Daily)
        .values(row)
        .onConflictDoUpdate({
          target: [ga4Daily.metricDate, ga4Daily.sourceMedium, ga4Daily.campaign, ga4Daily.isDemo],
          set: {
            sessions: row.sessions,
            users: row.users,
            newUsers: row.newUsers,
            engagedSessions: row.engagedSessions,
            avgSessionSec: row.avgSessionSec,
            pageviews: row.pageviews,
            viewItem: row.viewItem,
            addToCart: row.addToCart,
            quizComplete: row.quizComplete,
            generateLead: row.generateLead,
            whatsappClick: row.whatsappClick,
            phoneClick: row.phoneClick,
          },
        });
      upserted++;
    }

    return {
      platform: "ga4",
      status: "ok",
      rowsUpserted: upserted,
      durationMs: Date.now() - started,
      message: `Синхронизировано ${upserted} строк GA4`,
    };
  } catch (err) {
    return {
      platform: "ga4",
      status: "error",
      rowsUpserted: 0,
      durationMs: Date.now() - started,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
