import { and, desc, eq, lt, sql } from "drizzle-orm";
import { getDb, isDbConfigured } from "@/db";
import { syncRuns, webEvents } from "@/db/schema";
import { addDaysIso, getBishkekTodayIso } from "@/lib/analytics/metrics";
import { syncAqi } from "./aqi";
import { syncGa4 } from "./ga4";
import { parseServiceAccountJson } from "./google-auth";
import { syncGsc } from "./gsc";
import { normalizeMetaAccountId, syncMetaAds } from "./meta-ads";
import {
  recordSyncRun,
  withTimeout,
  type ConnectorPlatform,
  type SyncDateRange,
  type SyncResult,
} from "./types";
import { syncVercel } from "./vercel";

export async function cleanupOldWebEvents(retentionDays = 90): Promise<SyncResult> {
  const started = Date.now();
  if (!isDbConfigured()) {
    return {
      platform: "cleanup",
      status: "skipped",
      rowsUpserted: 0,
      durationMs: Date.now() - started,
      message: "DATABASE_URL не настроен",
    };
  }

  try {
    const db = getDb();
    const cutoff = new Date(Date.now() - retentionDays * 86_400_000);
    const deleted = await db
      .delete(webEvents)
      .where(and(eq(webEvents.isDemo, false), lt(webEvents.occurredAt, cutoff)))
      .returning({ id: webEvents.id });

    return {
      platform: "cleanup",
      status: "ok",
      rowsUpserted: deleted.length,
      durationMs: Date.now() - started,
      message: `Удалено ${deleted.length} событий web_events старше ${retentionDays} дней`,
    };
  } catch (err) {
    return {
      platform: "cleanup",
      status: "error",
      rowsUpserted: 0,
      durationMs: Date.now() - started,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export interface ParallelTaskSpec {
  platform: ConnectorPlatform;
  run: () => Promise<SyncResult>;
}

export async function runWithParallelIsolation(
  tasks: ParallelTaskSpec[],
  perConnectorTimeoutMs: number = 20_000,
): Promise<SyncResult[]> {
  const settled = await Promise.allSettled(
    tasks.map((task) => withTimeout(task.run(), perConnectorTimeoutMs, task.platform)),
  );

  return settled.map((item, idx) => {
    const platform = tasks[idx].platform;
    if (item.status === "fulfilled") {
      return item.value;
    }
    return {
      platform,
      status: "error",
      rowsUpserted: 0,
      durationMs: perConnectorTimeoutMs,
      error: item.reason instanceof Error ? item.reason.message : String(item.reason),
    };
  });
}

export async function runSyncAll(options: {
  platforms?: ConnectorPlatform[];
  from?: string;
  to?: string;
  triggerType?: "manual" | "cron";
  includeCleanup?: boolean;
  perConnectorTimeoutMs?: number;
} = {}): Promise<SyncResult[]> {
  const today = getBishkekTodayIso();
  const range: SyncDateRange = {
    from: options.from || addDaysIso(today, -6),
    to: options.to || today,
  };

  const requested = options.platforms ?? ["meta_ads", "ga4", "gsc", "vercel", "aqi"];
  const unique = Array.from(new Set(requested));
  if (options.includeCleanup && !unique.includes("cleanup")) {
    unique.push("cleanup");
  }

  const taskMap: Record<ConnectorPlatform, () => Promise<SyncResult>> = {
    meta_ads: () => syncMetaAds(range),
    ga4: () => syncGa4(range),
    gsc: () => syncGsc(range),
    vercel: () => syncVercel(),
    aqi: () => syncAqi(),
    cleanup: () => cleanupOldWebEvents(90),
  };

  const specs: ParallelTaskSpec[] = unique.map((platform) => ({
    platform,
    run: taskMap[platform],
  }));

  const results = await runWithParallelIsolation(specs, options.perConnectorTimeoutMs ?? 20_000);
  const trigger = options.triggerType ?? "manual";
  await Promise.all(results.map((r) => recordSyncRun(r, trigger)));
  return results;
}

export async function getIntegrationStatuses() {
  const sa = parseServiceAccountJson(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
  const metaToken = Boolean(String(process.env.META_ACCESS_TOKEN || "").trim());
  const metaAccount = Boolean(normalizeMetaAccountId(process.env.META_AD_ACCOUNT_ID));
  const ga4Prop = Boolean(String(process.env.GA4_PROPERTY_ID || "").trim());
  const gscSite = Boolean(String(process.env.GSC_SITE_URL || "https://aera-kg.vercel.app/").trim());
  const vercelToken = Boolean(String(process.env.AERA_VERCEL_TOKEN || process.env.VERCEL_API_TOKEN || "").trim());
  const vercelProject = Boolean(String(process.env.AERA_VERCEL_PROJECT_ID || process.env.VERCEL_STOREFRONT_PROJECT_ID || "").trim());
  const geminiKey = Boolean(String(process.env.GEMINI_API_KEY || "").trim());
  const openRouterKey = Boolean(String(process.env.OPENROUTER_API_KEY || "").trim());
  const tgToken = Boolean(String(process.env.TELEGRAM_BOT_TOKEN || "").trim());
  const tgChat = Boolean(String(process.env.TELEGRAM_CHAT_ID || "").trim());
  const dbReady = isDbConfigured();

  let recentRuns: Array<typeof syncRuns.$inferSelect> = [];
  let webEventsCount = 0;

  if (dbReady) {
    try {
      const db = getDb();
      const [runs, cntRows] = await Promise.all([
        db.select().from(syncRuns).orderBy(desc(syncRuns.startedAt)).limit(20),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(webEvents)
          .where(eq(webEvents.isDemo, false)),
      ]);
      recentRuns = runs;
      webEventsCount = cntRows[0]?.count ?? 0;
    } catch {
      // ignore if schema not pushed yet
    }
  }

  const lastByPlatform = new Map<string, typeof syncRuns.$inferSelect>();
  for (const run of recentRuns) {
    if (!lastByPlatform.has(run.platform)) lastByPlatform.set(run.platform, run);
  }

  const integrations = [
    {
      id: "neon",
      name: "Neon PostgreSQL",
      configured: dbReady,
      canSync: false,
      envHint: "DATABASE_URL",
      lastRun: null,
    },
    {
      id: "meta_ads",
      name: "Meta Ads (FB / Instagram)",
      configured: metaToken && metaAccount,
      canSync: true,
      envHint: "META_ACCESS_TOKEN, META_AD_ACCOUNT_ID",
      lastRun: lastByPlatform.get("meta_ads") || null,
    },
    {
      id: "ga4",
      name: "Google Analytics 4",
      configured: Boolean(sa && ga4Prop),
      canSync: true,
      envHint: "GOOGLE_SERVICE_ACCOUNT_JSON, GA4_PROPERTY_ID",
      lastRun: lastByPlatform.get("ga4") || null,
    },
    {
      id: "gsc",
      name: "Google Search Console",
      configured: Boolean(sa && gscSite),
      canSync: true,
      envHint: "GOOGLE_SERVICE_ACCOUNT_JSON, GSC_SITE_URL",
      lastRun: lastByPlatform.get("gsc") || null,
    },
    {
      id: "vercel",
      name: "Vercel API (Деплои)",
      configured: vercelToken && vercelProject,
      canSync: true,
      envHint: "AERA_VERCEL_TOKEN, AERA_VERCEL_PROJECT_ID",
      lastRun: lastByPlatform.get("vercel") || null,
    },
    {
      id: "aqi",
      name: "AQI Бишкека (Синк смога)",
      configured: dbReady,
      canSync: true,
      envHint: "WAQI_TOKEN (опционально) + Sensor.Community",
      lastRun: lastByPlatform.get("aqi") || null,
    },
    {
      id: "gemini",
      name: "Google AI Studio (Gemini)",
      configured: geminiKey,
      canSync: false,
      envHint: "GEMINI_API_KEY",
      lastRun: null,
    },
    {
      id: "openrouter",
      name: "OpenRouter (Free Models)",
      configured: openRouterKey,
      canSync: false,
      envHint: "OPENROUTER_API_KEY",
      lastRun: null,
    },
    {
      id: "telegram",
      name: "Telegram Bot (Дайджест)",
      configured: tgToken && tgChat,
      canSync: false,
      envHint: "TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID",
      lastRun: null,
    },
  ];

  return { integrations, recentRuns, webEventsCount };
}
