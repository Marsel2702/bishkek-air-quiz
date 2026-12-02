import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb, isDbConfigured } from "@/db";
import { appSettings } from "@/db/schema";
import { DEFAULT_APP_SETTINGS } from "@/db/sku-defaults";
import { requireAuth } from "@/lib/auth/guard";

const patchSettingsSchema = z.object({
  usd_kgs_rate: z.coerce.number().min(10).max(500).optional(),
  ai_model: z.enum(["gemini-4-hydrogen", "gemini-4-argon", "gemini-4-neon", "gemini-3.5-flash-lite"]).optional(),
  cpl_stop_loss_kgs: z.coerce.number().min(10).max(50_000).optional(),
  telegram_digest_enabled: z.boolean().optional(),
});

export async function GET(request: NextRequest) {
  const denied = await requireAuth(request);
  if (denied) return denied;

  if (!isDbConfigured()) {
    return NextResponse.json({
      ok: true,
      dbConfigured: false,
      settings: DEFAULT_APP_SETTINGS,
    });
  }

  const db = getDb();
  const rows = await db.select().from(appSettings);
  const merged: Record<string, unknown> = { ...DEFAULT_APP_SETTINGS };
  for (const row of rows) {
    merged[row.key] = row.valueJson;
  }

  return NextResponse.json({ ok: true, dbConfigured: true, settings: merged });
}

export async function PATCH(request: NextRequest) {
  const denied = await requireAuth(request);
  if (denied) return denied;
  if (!isDbConfigured()) {
    return NextResponse.json({ ok: false, error: "DATABASE_URL не настроен" }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Некорректный JSON" }, { status: 400 });
  }

  const parsed = patchSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Ошибка валидации" }, { status: 400 });
  }

  const db = getDb();
  for (const [key, value] of Object.entries(parsed.data)) {
    if (value === undefined) continue;
    await db
      .insert(appSettings)
      .values({ key, valueJson: value, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { valueJson: value, updatedAt: new Date() },
      });
  }

  const rows = await db.select().from(appSettings);
  const merged: Record<string, unknown> = { ...DEFAULT_APP_SETTINGS };
  for (const row of rows) {
    merged[row.key] = row.valueJson;
  }
  return NextResponse.json({ ok: true, settings: merged });
}
