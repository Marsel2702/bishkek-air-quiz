import { NextResponse, type NextRequest } from "next/server";
import { addDaysIso, getBishkekTodayIso } from "@/lib/analytics/metrics";
import { requireAuth } from "@/lib/auth/guard";
import { runSyncAll } from "@/lib/connectors/orchestrator";

export async function GET(request: NextRequest) {
  const denied = await requireAuth(request, { allowCron: true, allowApiKey: true });
  if (denied) return denied;

  const today = getBishkekTodayIso();
  const from = addDaysIso(today, -6);

  const results = await runSyncAll({
    platforms: ["meta_ads", "ga4", "gsc", "vercel", "aqi"],
    from,
    to: today,
    triggerType: "cron",
    includeCleanup: true,
    perConnectorTimeoutMs: 20_000,
  });

  return NextResponse.json({
    ok: true,
    range: { from, to: today },
    results,
  });
}
