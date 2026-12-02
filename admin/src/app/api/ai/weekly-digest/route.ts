import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, isDbConfigured } from "@/db";
import { appSettings } from "@/db/schema";
import { addDaysIso, getBishkekTodayIso } from "@/lib/analytics/metrics";
import { requireAuth } from "@/lib/auth/guard";
import { classifyGeminiError, runPeriodAudit } from "@/lib/ai/gemini";

export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const denied = await requireAuth(request, { allowCron: true, allowApiKey: true });
  if (denied) return denied;

  if (!isDbConfigured()) {
    return NextResponse.json({ ok: true, skipped: true, reason: "DATABASE_URL не настроен" });
  }

  const force = request.nextUrl.searchParams.get("force") === "true";
  const db = getDb();
  const [setting] = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, "telegram_digest_enabled"))
    .limit(1);

  const enabled = Boolean(setting?.valueJson);
  if (!enabled && !force) {
    return NextResponse.json({ ok: true, skipped: true, reason: "telegram_digest_enabled=false" });
  }

  const today = getBishkekTodayIso();
  const from = addDaysIso(today, -6);

  try {
    const res = await runPeriodAudit({
      from,
      to: today,
      isDemo: false,
      reportType: "weekly_digest",
      sendToTelegram: true,
    });
    return NextResponse.json({ ok: true, ...res });
  } catch (err) {
    const classified = classifyGeminiError(err);
    return NextResponse.json(
      { ok: false, code: classified.code, error: classified.message },
      { status: classified.status },
    );
  }
}
