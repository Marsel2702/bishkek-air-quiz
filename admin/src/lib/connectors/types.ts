import { eq } from "drizzle-orm";
import { getDb, isDbConfigured } from "@/db";
import { appSettings, syncRuns } from "@/db/schema";

export type ConnectorPlatform = "meta_ads" | "ga4" | "gsc" | "vercel" | "aqi" | "cleanup";

export interface SyncResult {
  platform: ConnectorPlatform;
  status: "ok" | "skipped" | "error";
  rowsUpserted: number;
  durationMs: number;
  message?: string;
  error?: string;
  details?: Record<string, unknown>;
}

export interface SyncDateRange {
  from: string;
  to: string;
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs: number = 15_000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number = 20_000,
  label: string = "task",
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function getCurrentFxRate(): Promise<number> {
  if (!isDbConfigured()) return 87.5;
  try {
    const db = getDb();
    const [row] = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, "usd_kgs_rate"))
      .limit(1);
    const val = Number(row?.valueJson);
    return Number.isFinite(val) && val > 10 ? val : 87.5;
  } catch {
    return 87.5;
  }
}

export async function recordSyncRun(
  result: SyncResult,
  triggerType: "manual" | "cron" | "import" = "manual",
): Promise<void> {
  if (!isDbConfigured()) return;
  try {
    const db = getDb();
    const now = new Date();
    const started = new Date(now.getTime() - Math.max(0, result.durationMs));
    await db.insert(syncRuns).values({
      platform: result.platform,
      triggerType,
      status: result.status,
      rowsUpserted: result.rowsUpserted,
      errorMessage: result.error ? result.error.slice(0, 500) : null,
      startedAt: started,
      finishedAt: now,
    });
  } catch {
    // Non-blocking log
  }
}
