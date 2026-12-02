import { getDb, isDbConfigured } from "@/db";
import { vercelSnapshots } from "@/db/schema";
import { getBishkekTodayIso } from "@/lib/analytics/metrics";
import { fetchWithTimeout, type SyncResult } from "./types";

export interface RawVercelDeployment {
  uid?: string;
  id?: string;
  state?: string;
  readyState?: string;
  url?: string;
  created?: number;
  buildingAt?: number;
  ready?: number;
  meta?: {
    githubCommitSha?: string;
    githubCommitMessage?: string;
  };
}

export function normalizeVercelDeployments(deployments: RawVercelDeployment[]) {
  const out: Array<{
    snapshotDate: string;
    deploymentId: string;
    state: string;
    url: string | null;
    commitSha: string | null;
    commitMessage: string | null;
    buildDurationMs: number | null;
    errorCount: number;
    rawJson: Record<string, unknown>;
    isDemo: boolean;
  }> = [];

  for (const d of deployments) {
    const id = String(d.uid || d.id || "").trim();
    if (!id) continue;
    const createdMs = Number(d.created) || Date.now();
    const snapshotDate = getBishkekTodayIso(new Date(createdMs));
    const state = String(d.readyState || d.state || "UNKNOWN").toUpperCase();
    const startBuild = Number(d.buildingAt) || createdMs;
    const readyAt = Number(d.ready) || 0;
    const buildDurationMs = readyAt > startBuild ? readyAt - startBuild : null;

    out.push({
      snapshotDate,
      deploymentId: id,
      state,
      url: d.url ? String(d.url) : null,
      commitSha: d.meta?.githubCommitSha ? String(d.meta.githubCommitSha).slice(0, 12) : null,
      commitMessage: d.meta?.githubCommitMessage ? String(d.meta.githubCommitMessage).slice(0, 200) : null,
      buildDurationMs,
      errorCount: state === "ERROR" || state === "FAILED" ? 1 : 0,
      rawJson: d as unknown as Record<string, unknown>,
      isDemo: false,
    });
  }
  return out;
}

function getVercelEnv() {
  return {
    token: String(process.env.AERA_VERCEL_TOKEN || process.env.VERCEL_API_TOKEN || "").trim(),
    projectId: String(process.env.AERA_VERCEL_PROJECT_ID || process.env.VERCEL_STOREFRONT_PROJECT_ID || "").trim(),
    teamId: String(process.env.AERA_VERCEL_TEAM_ID || process.env.VERCEL_TEAM_ID || "").trim(),
  };
}

export async function testVercelConnection(): Promise<{ ok: boolean; message: string }> {
  const { token, projectId, teamId } = getVercelEnv();
  if (!token || !projectId) {
    return { ok: false, message: "Не заданы AERA_VERCEL_TOKEN или AERA_VERCEL_PROJECT_ID" };
  }
  const qs = new URLSearchParams({ projectId, limit: "1" });
  if (teamId) qs.set("teamId", teamId);

  const res = await fetchWithTimeout(
    `https://api.vercel.com/v6/deployments?${qs.toString()}`,
    { headers: { Authorization: `Bearer ${token}` } },
    12_000,
  );
  const json = (await res.json()) as { deployments?: RawVercelDeployment[]; error?: { message?: string } };
  if (!res.ok || json.error) {
    return { ok: false, message: json.error?.message || `Vercel API HTTP ${res.status}` };
  }
  return {
    ok: true,
    message: `Vercel проект подключён (деплоев в ответе: ${json.deployments?.length ?? 0})`,
  };
}

export async function syncVercel(): Promise<SyncResult> {
  const started = Date.now();
  const { token, projectId, teamId } = getVercelEnv();

  if (!token || !projectId) {
    return {
      platform: "vercel",
      status: "skipped",
      rowsUpserted: 0,
      durationMs: Date.now() - started,
      message: "AERA_VERCEL_TOKEN / AERA_VERCEL_PROJECT_ID не заданы",
    };
  }
  if (!isDbConfigured()) {
    return {
      platform: "vercel",
      status: "skipped",
      rowsUpserted: 0,
      durationMs: Date.now() - started,
      message: "DATABASE_URL не настроен",
    };
  }

  try {
    const qs = new URLSearchParams({ projectId, limit: "25" });
    if (teamId) qs.set("teamId", teamId);
    const res = await fetchWithTimeout(
      `https://api.vercel.com/v6/deployments?${qs.toString()}`,
      { headers: { Authorization: `Bearer ${token}` } },
      12_000,
    );
    const json = (await res.json()) as { deployments?: RawVercelDeployment[]; error?: { message?: string } };
    if (!res.ok || json.error) {
      throw new Error(json.error?.message || `Vercel API HTTP ${res.status}`);
    }

    const rows = normalizeVercelDeployments(json.deployments || []);
    const db = getDb();
    let upserted = 0;

    for (const row of rows) {
      await db
        .insert(vercelSnapshots)
        .values(row)
        .onConflictDoUpdate({
          target: [vercelSnapshots.deploymentId, vercelSnapshots.isDemo],
          set: {
            state: row.state,
            url: row.url,
            commitSha: row.commitSha,
            commitMessage: row.commitMessage,
            buildDurationMs: row.buildDurationMs,
            errorCount: row.errorCount,
            rawJson: row.rawJson,
          },
        });
      upserted++;
    }

    return {
      platform: "vercel",
      status: "ok",
      rowsUpserted: upserted,
      durationMs: Date.now() - started,
      message: `Обновлено ${upserted} деплоев Vercel`,
    };
  } catch (err) {
    return {
      platform: "vercel",
      status: "error",
      rowsUpserted: 0,
      durationMs: Date.now() - started,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
