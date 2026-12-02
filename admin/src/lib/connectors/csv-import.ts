import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, isDbConfigured } from "@/db";
import { adMetricsDaily, ga4Daily, gscDaily, sales, skuCatalog } from "@/db/schema";
import { calculateLineItem, round2 } from "@/lib/analytics/metrics";
import { getCurrentFxRate, recordSyncRun } from "./types";

export type ImportTarget = "meta_ads" | "ga4" | "gsc" | "sales" | "manual_ad_spend";

function detectDelimiter(headerLine: string): string {
  const candidates = [",", ";", "\t"];
  let best = ",";
  let maxCount = 0;
  for (const ch of candidates) {
    const count = headerLine.split(ch).length - 1;
    if (count > maxCount) {
      maxCount = count;
      best = ch;
    }
  }
  return best;
}

export function parseCsvText(rawText: string): Array<Record<string, string>> {
  const text = String(rawText || "").replace(/^\uFEFF/, "").trim();
  if (!text) return [];

  const firstNewline = text.search(/\r?\n/);
  const firstLine = firstNewline === -1 ? text : text.slice(0, firstNewline);
  const delimiter = detectDelimiter(firstLine);

  const rows: string[][] = [];
  let curRow: string[] = [];
  let curField = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          curField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        curField += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      curRow.push(curField.trim());
      curField = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      curRow.push(curField.trim());
      if (curRow.some((cell) => cell !== "")) rows.push(curRow);
      curRow = [];
      curField = "";
    } else {
      curField += ch;
    }
  }
  curRow.push(curField.trim());
  if (curRow.some((cell) => cell !== "")) rows.push(curRow);

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const out: Array<Record<string, string>> = [];

  for (let r = 1; r < rows.length; r++) {
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      if (headers[c]) obj[headers[c]] = rows[r][c] ?? "";
    }
    out.push(obj);
  }
  return out;
}

function pick(row: Record<string, string>, keys: string[]): string {
  for (const k of keys) {
    const val = row[k.toLowerCase()];
    if (val !== undefined && val !== "") return val.trim();
  }
  return "";
}

function num(val: string, fallback = 0): number {
  if (!val) return fallback;
  const normalized = val.replace(/\s+/g, "").replace(",", ".").replace(/%$/, "");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : fallback;
}

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ожидается дата YYYY-MM-DD");

export interface ImportRunResult {
  ok: boolean;
  dryRun: boolean;
  totalRows: number;
  validRows: number;
  importedRows: number;
  preview: Array<Record<string, unknown>>;
  errors: Array<{ row: number; message: string }>;
}

export async function processImportPayload(params: {
  target: ImportTarget;
  format: "csv" | "json";
  content: string;
  dryRun: boolean;
  isDemo: boolean;
  fxRateOverride?: number;
}): Promise<ImportRunResult> {
  const started = Date.now();
  let rawRows: Array<Record<string, string>> = [];

  if (params.format === "json") {
    const parsedJson = JSON.parse(params.content) as unknown;
    if (!Array.isArray(parsedJson)) {
      throw new Error("JSON должен быть массивом объектов");
    }
    rawRows = parsedJson.map((item) => {
      const rec: Record<string, string> = {};
      if (item && typeof item === "object") {
        for (const [k, v] of Object.entries(item as Record<string, unknown>)) {
          rec[k.toLowerCase()] = v === null || v === undefined ? "" : String(v);
        }
      }
      return rec;
    });
  } else {
    rawRows = parseCsvText(params.content);
  }

  const fxRate =
    params.fxRateOverride && params.fxRateOverride > 10
      ? params.fxRateOverride
      : await getCurrentFxRate();

  const errors: Array<{ row: number; message: string }> = [];
  const normalizedRows: Array<Record<string, unknown>> = [];

  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    const rowNum = i + 1;
    try {
      if (params.target === "meta_ads" || params.target === "manual_ad_spend") {
        const dateVal = pick(r, ["date", "date_start", "metric_date", "reporting starts", "дата"]);
        const dCheck = dateSchema.safeParse(dateVal.slice(0, 10));
        if (!dCheck.success) throw new Error("Некорректная дата");

        const platform =
          params.target === "meta_ads"
            ? "meta_ads"
            : pick(r, ["platform", "channel", "канал"]) || "lalafo";
        const campaignName = pick(r, ["campaign_name", "campaign", "название кампании", "кампания"]) || "Импорт";
        const campaignId = pick(r, ["campaign_id", "id кампании"]) || campaignName.slice(0, 40);
        const adName = pick(r, ["ad_name", "ad", "объявление"]) || "";
        const spendUsd = num(pick(r, ["spend_usd", "spend", "amount spent (usd)", "расход usd"]));
        const spendKgsInput = num(pick(r, ["spend_kgs", "расход сом", "расход"]), -1);
        const spendKgs = spendKgsInput >= 0 ? round2(spendKgsInput) : round2(spendUsd * fxRate);

        normalizedRows.push({
          metricDate: dCheck.data,
          platform,
          campaignId,
          campaignName,
          adsetName: pick(r, ["adset_name", "ad set name", "группа"]),
          adName,
          spendUsd: spendUsd.toFixed(4),
          fxRateUsed: fxRate.toFixed(4),
          spendKgs: spendKgs.toFixed(2),
          impressions: Math.max(0, Math.round(num(pick(r, ["impressions", "показы"])))),
          reach: Math.max(0, Math.round(num(pick(r, ["reach", "охват"])))),
          clicks: Math.max(0, Math.round(num(pick(r, ["clicks", "link clicks", "клики"])))),
          ctr: num(pick(r, ["ctr", "ctr (all)"])).toFixed(4),
          cpcUsd: num(pick(r, ["cpc", "cpc_usd"])).toFixed(4),
          cpmUsd: num(pick(r, ["cpm", "cpm_usd"])).toFixed(4),
          leadsCount: Math.max(0, Math.round(num(pick(r, ["leads", "leads_count", "лиды"])))),
          messagingStarted: Math.max(
            0,
            Math.round(num(pick(r, ["messaging_started", "messaging conversations started", "переписки"]))),
          ),
          purchasesReported: Math.max(0, Math.round(num(pick(r, ["purchases", "purchases_reported", "покупки"])))),
          isDemo: params.isDemo,
        });
      } else if (params.target === "gsc") {
        const dateVal = pick(r, ["date", "metric_date", "дата"]);
        const dCheck = dateSchema.safeParse(dateVal.slice(0, 10));
        if (!dCheck.success) throw new Error("Некорректная дата");
        const query = pick(r, ["query", "top queries", "запрос"]);
        if (!query) throw new Error("Отсутствует query/запрос");

        const clicks = Math.max(0, Math.round(num(pick(r, ["clicks", "клики"]))));
        const impressions = Math.max(0, Math.round(num(pick(r, ["impressions", "показы"]))));
        let ctrVal = num(pick(r, ["ctr"]));
        if (ctrVal > 1) ctrVal = ctrVal / 100;

        normalizedRows.push({
          metricDate: dCheck.data,
          query: query.slice(0, 300),
          page: (pick(r, ["page", "url", "страница"]) || "/").slice(0, 300),
          clicks,
          impressions,
          ctr: ctrVal.toFixed(5),
          position: num(pick(r, ["position", "позиция"]), 10).toFixed(2),
          isDemo: params.isDemo,
        });
      } else if (params.target === "ga4") {
        const dateVal = pick(r, ["date", "metric_date", "дата"]);
        const dCheck = dateSchema.safeParse(dateVal.slice(0, 10));
        if (!dCheck.success) throw new Error("Некорректная дата");
        normalizedRows.push({
          metricDate: dCheck.data,
          sourceMedium: pick(r, ["source_medium", "session source / medium", "источник"]) || "(direct) / (none)",
          campaign: pick(r, ["campaign", "кампания"]) || "(not set)",
          sessions: Math.max(0, Math.round(num(pick(r, ["sessions", "сеансы"])))),
          users: Math.max(0, Math.round(num(pick(r, ["users", "total users", "пользователи"])))),
          newUsers: Math.max(0, Math.round(num(pick(r, ["new_users", "new users"])))),
          engagedSessions: Math.max(0, Math.round(num(pick(r, ["engaged_sessions"])))),
          avgSessionSec: num(pick(r, ["avg_session_sec"])).toFixed(2),
          pageviews: Math.max(0, Math.round(num(pick(r, ["pageviews", "views", "просмотры"])))),
          viewItem: Math.max(0, Math.round(num(pick(r, ["view_item"])))),
          addToCart: Math.max(0, Math.round(num(pick(r, ["add_to_cart"])))),
          quizComplete: Math.max(0, Math.round(num(pick(r, ["quiz_complete"])))),
          generateLead: Math.max(0, Math.round(num(pick(r, ["generate_lead", "leads"])))),
          whatsappClick: Math.max(0, Math.round(num(pick(r, ["whatsapp_click"])))),
          phoneClick: Math.max(0, Math.round(num(pick(r, ["phone_click"])))),
          isDemo: params.isDemo,
        });
      } else if (params.target === "sales") {
        const dateVal = pick(r, ["sale_date", "date", "дата"]);
        const dCheck = dateSchema.safeParse(dateVal.slice(0, 10));
        if (!dCheck.success) throw new Error("Некорректная дата");
        const sku = pick(r, ["sku", "артикул"]) || "AR-6662";
        const quantity = Math.max(1, Math.round(num(pick(r, ["quantity", "qty", "кол-во"]), 1)));
        const unitPrice = num(pick(r, ["unit_price_kgs", "price", "цена"]), 0);
        const unitCogs = num(pick(r, ["unit_cogs_kgs", "cogs", "себестоимость"]), 0);
        const delivery = num(pick(r, ["delivery_cost_kgs", "delivery", "доставка"]), 0);
        const discount = num(pick(r, ["discount_kgs", "discount", "скидка"]), 0);
        const computed = calculateLineItem({
          quantity,
          unitPriceKgs: unitPrice,
          discountKgs: discount,
          unitCogsKgs: unitCogs,
          deliveryCostKgs: delivery,
          otherCostKgs: 0,
        });
        normalizedRows.push({
          orderGroupId:
            pick(r, ["order_group_id"]) || `imp-${dCheck.data.replace(/-/g, "")}-${randomUUID().slice(0, 6)}`,
          saleDate: dCheck.data,
          sku,
          productName: pick(r, ["product_name", "model", "товар"]) || sku,
          packageType: pick(r, ["package_type"]) || "base",
          quantity: computed.quantity,
          unitPriceKgs: computed.unitPriceKgs.toFixed(2),
          discountKgs: computed.discountKgs.toFixed(2),
          totalRevenueKgs: computed.totalRevenueKgs.toFixed(2),
          unitCogsKgs: computed.unitCogsKgs.toFixed(2),
          deliveryCostKgs: computed.deliveryCostKgs.toFixed(2),
          otherCostKgs: "0.00",
          netProfitKgs: computed.netProfitKgs.toFixed(2),
          channel: pick(r, ["channel", "канал"]) || "direct",
          district: pick(r, ["district", "район"]) || null,
          paymentMethod: pick(r, ["payment_method", "оплата"]) || "MBank",
          status: "completed",
          customerNote: pick(r, ["customer_note", "note", "комментарий"]) || "Импорт CSV",
          isDemo: params.isDemo,
        });
      }
    } catch (err) {
      errors.push({
        row: rowNum,
        message: err instanceof Error ? err.message : "Ошибка разбора строки",
      });
    }
  }

  if (params.dryRun || !isDbConfigured()) {
    return {
      ok: true,
      dryRun: true,
      totalRows: rawRows.length,
      validRows: normalizedRows.length,
      importedRows: 0,
      preview: normalizedRows.slice(0, 10),
      errors: errors.slice(0, 20),
    };
  }

  const db = getDb();
  let importedRows = 0;

  if (params.target === "meta_ads" || params.target === "manual_ad_spend") {
    for (const row of normalizedRows as Array<typeof adMetricsDaily.$inferInsert>) {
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
            spendUsd: row.spendUsd,
            fxRateUsed: sql`COALESCE(${adMetricsDaily.fxRateUsed}, excluded.fx_rate_used)`,
            spendKgs: sql`ROUND(excluded.spend_usd * COALESCE(${adMetricsDaily.fxRateUsed}, excluded.fx_rate_used), 2)`,
            impressions: row.impressions,
            reach: row.reach,
            clicks: row.clicks,
            ctr: row.ctr,
            leadsCount: row.leadsCount,
            messagingStarted: row.messagingStarted,
            purchasesReported: row.purchasesReported,
          },
        });
      importedRows++;
    }
  } else if (params.target === "gsc") {
    for (const row of normalizedRows as Array<typeof gscDaily.$inferInsert>) {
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
      importedRows++;
    }
  } else if (params.target === "ga4") {
    for (const row of normalizedRows as Array<typeof ga4Daily.$inferInsert>) {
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
            pageviews: row.pageviews,
            generateLead: row.generateLead,
          },
        });
      importedRows++;
    }
  } else if (params.target === "sales") {
    const skuRows = await db.select().from(skuCatalog);
    const skuMap = new Map(skuRows.map((s) => [s.sku, s]));
    for (const row of normalizedRows as Array<typeof sales.$inferInsert>) {
      const cat = skuMap.get(row.sku);
      if (cat && Number(row.unitCogsKgs) === 0) {
        const c = calculateLineItem({
          quantity: row.quantity ?? 1,
          unitPriceKgs: Number(row.unitPriceKgs),
          discountKgs: Number(row.discountKgs || 0),
          unitCogsKgs: Number(cat.cogsKgs),
          deliveryCostKgs: Number(row.deliveryCostKgs || 0),
        });
        row.unitCogsKgs = c.unitCogsKgs.toFixed(2);
        row.netProfitKgs = c.netProfitKgs.toFixed(2);
        row.productName = cat.name;
      }
      await db.insert(sales).values(row);
      importedRows++;
    }
  }

  await recordSyncRun(
    {
      platform: params.target === "meta_ads" ? "meta_ads" : params.target === "gsc" ? "gsc" : "ga4",
      status: "ok",
      rowsUpserted: importedRows,
      durationMs: Date.now() - started,
      message: `CSV/JSON импорт (${params.target}): ${importedRows} строк`,
    },
    "import",
  );

  return {
    ok: true,
    dryRun: false,
    totalRows: rawRows.length,
    validRows: normalizedRows.length,
    importedRows,
    preview: normalizedRows.slice(0, 10),
    errors: errors.slice(0, 20),
  };
}
