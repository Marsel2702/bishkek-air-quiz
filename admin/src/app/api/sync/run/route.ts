import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { addDaysIso, getBishkekTodayIso } from "@/lib/analytics/metrics";
import { requireAuth } from "@/lib/auth/guard";
import { runSyncAll } from "@/lib/connectors/orchestrator";
import type { ConnectorPlatform } from "@/lib/connectors/types";

const runSchema = z.object({
  platform: z.enum(["all", "meta_ads", "ga4", "gsc", "vercel", "aqi", "cleanup"]).default("all"),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function POST(request: NextRequest) {
  const denied = await requireAuth(request, { allowApiKey: true });
  if (denied) return denied;

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = runSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Некорректные параметры синка" }, { status: 400 });
  }

  const today = getBishkekTodayIso();
  const from = parsed.data.from || addDaysIso(today, -13);
  const to = parsed.data.to || today;
  const target = parsed.data.platform;

  const platforms: ConnectorPlatform[] =
    target === "all" ? ["meta_ads", "ga4", "gsc", "vercel", "aqi"] : [target];

  const results = await runSyncAll({
    platforms,
    from,
    to,
    triggerType: "manual",
    includeCleanup: target === "all",
    perConnectorTimeoutMs: 20_000,
  });

  return NextResponse.json({ ok: true, range: { from, to }, results });
}
