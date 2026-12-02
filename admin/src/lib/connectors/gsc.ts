import { getDb, isDbConfigured } from "@/db";
import { gscDaily } from "@/db/schema";
import { getGoogleAccessToken, parseServiceAccountJson } from "./google-auth";
import { fetchWithTimeout, type SyncDateRange, type SyncResult } from "./types";

const GSC_SCOPE = ["https://www.googleapis.com/auth/webmasters.readonly"];

export interface RawGscRow {
  keys?: string[];
  clicks?: number;
  impressions?: number;
  ctr?: number;
  position?: number;
}

export function extractPagePath(rawPage: string | undefined): string {
  const s = String(rawPage || "").trim();
  if (!s) return "/";
  try {
    const u = new URL(s);
    return (u.pathname || "/") + (u.search || "");
  } catch {
    return s.startsWith("/") ? s : "/" + s;
  }
}

export function normalizeGscRows(rows: RawGscRow[]) {
  const result: Array<{
    metricDate: string;
    query: string;
    page: string;
    clicks: number;
    impressions: number;
    ctr: string;
    position: string;
    isDemo: boolean;
  }> = [];

  for (const r of rows) {
    const [metricDate, query, rawPage] = r.keys || [];
    if (!metricDate || !/^\d{4}-\d{2}-\d{2}$/.test(metricDate)) continue;
    const cleanQuery = String(query || "").trim();
    if (!cleanQuery) continue;

    result.push({
      metricDate,
      query: cleanQuery.slice(0, 300),
      page: extractPagePath(rawPage).slice(0, 300),
      clicks: Math.max(0, Math.round(Number(r.clicks) || 0)),
      impressions: Math.max(0, Math.round(Number(r.impressions) || 0)),
      ctr: (Number(r.ctr) || 0).toFixed(5),
      position: (Number(r.position) || 0).toFixed(2),
      isDemo: false,
    });
  }
  return result;
}

export async function testGscConnection(): Promise<{ ok: boolean; message: string }> {
  const sa = parseServiceAccountJson(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
  const siteUrl = String(process.env.GSC_SITE_URL || "https://aera-kg.vercel.app/").trim();
  if (!sa || !siteUrl) {
    return { ok: false, message: "Не заданы GOOGLE_SERVICE_ACCOUNT_JSON или GSC_SITE_URL" };
  }
  const token = await getGoogleAccessToken(GSC_SCOPE);
  const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}`;
  const res = await fetchWithTimeout(
    url,
    { headers: { Authorization: `Bearer ${token}` } },
    12_000,
  );
  const json = (await res.json()) as { siteUrl?: string; permissionLevel?: string; error?: { message?: string } };
  if (!res.ok || json.error) {
    return { ok: false, message: json.error?.message || `GSC API HTTP ${res.status}` };
  }
  return { ok: true, message: `Search Console подключён (${json.siteUrl}, права: ${json.permissionLevel})` };
}

export async function syncGsc(range: SyncDateRange): Promise<SyncResult> {
  const started = Date.now();
  const sa = parseServiceAccountJson(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
  const siteUrl = String(process.env.GSC_SITE_URL || "https://aera-kg.vercel.app/").trim();

  if (!sa || !siteUrl) {
    return {
      platform: "gsc",
      status: "skipped",
      rowsUpserted: 0,
      durationMs: Date.now() - started,
      message: "GOOGLE_SERVICE_ACCOUNT_JSON / GSC_SITE_URL не заданы",
    };
  }
  if (!isDbConfigured()) {
    return {
      platform: "gsc",
      status: "skipped",
      rowsUpserted: 0,
      durationMs: Date.now() - started,
      message: "DATABASE_URL не настроен",
    };
  }

  try {
    const token = await getGoogleAccessToken(GSC_SCOPE);
    const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`;
    const res = await fetchWithTimeout(
      url,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          startDate: range.from,
          endDate: range.to,
          dimensions: ["date", "query", "page"],
          rowLimit: 5000,
        }),
      },
      15_000,
    );
    const json = (await res.json()) as { rows?: RawGscRow[]; error?: { message?: string } };
    if (!res.ok || json.error) {
      throw new Error(json.error?.message || `GSC API HTTP ${res.status}`);
    }

    const normalized = normalizeGscRows(json.rows || []);
    const db = getDb();
    let upserted = 0;

    for (const row of normalized) {
      await db
        .insert(gscDaily)
        .values(row)
        .onConflictDoUpdate({
          target: [gscDaily.metricDate, gscDaily.query, gscDaily.page, gscDaily.isDemo],
          set: {
            clicks: row.clicks,
            impressions: row.impressions,
            ctr: row.ctr,
            position: row.position,
          },
        });
      upserted++;
    }

    return {
      platform: "gsc",
      status: "ok",
      rowsUpserted: upserted,
      durationMs: Date.now() - started,
      message: `Загружено ${upserted} строк Search Console`,
    };
  } catch (err) {
    return {
      platform: "gsc",
      status: "error",
      rowsUpserted: 0,
      durationMs: Date.now() - started,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
