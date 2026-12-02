import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getRawSql, isDbConfigured } from "@/db";
import { requireAuth } from "@/lib/auth/guard";
import { testGa4Connection } from "@/lib/connectors/ga4";
import { testGscConnection } from "@/lib/connectors/gsc";
import { testMetaAdsConnection } from "@/lib/connectors/meta-ads";
import { fetchWithTimeout } from "@/lib/connectors/types";
import { testVercelConnection } from "@/lib/connectors/vercel";

const testSchema = z.object({
  platform: z.enum(["neon", "meta_ads", "ga4", "gsc", "vercel", "gemini", "telegram", "aqi"]),
});

export async function POST(request: NextRequest) {
  const denied = await requireAuth(request);
  if (denied) return denied;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Некорректный JSON" }, { status: 400 });
  }

  const parsed = testSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Неизвестная платформа" }, { status: 400 });
  }

  const p = parsed.data.platform;

  try {
    if (p === "neon") {
      if (!isDbConfigured()) return NextResponse.json({ ok: false, message: "DATABASE_URL не задан" });
      await getRawSql()`SELECT 1`;
      return NextResponse.json({ ok: true, message: "Neon PostgreSQL отвечает" });
    }
    if (p === "meta_ads") {
      return NextResponse.json(await testMetaAdsConnection());
    }
    if (p === "ga4") {
      return NextResponse.json(await testGa4Connection());
    }
    if (p === "gsc") {
      return NextResponse.json(await testGscConnection());
    }
    if (p === "vercel") {
      return NextResponse.json(await testVercelConnection());
    }
    if (p === "gemini") {
      const key = String(process.env.GEMINI_API_KEY || "").trim();
      if (!key) return NextResponse.json({ ok: false, message: "GEMINI_API_KEY не задан" });
      const res = await fetchWithTimeout(
        `https://generativelanguage.googleapis.com/v1beta/models?pageSize=1&key=${encodeURIComponent(key)}`,
        {},
        8000,
      );
      if (!res.ok) {
        return NextResponse.json({ ok: false, message: `Google AI Studio HTTP ${res.status}` });
      }
      return NextResponse.json({ ok: true, message: "Ключ Google AI Studio действителен" });
    }
    if (p === "telegram") {
      const token = String(process.env.TELEGRAM_BOT_TOKEN || "").trim();
      const chatId = String(process.env.TELEGRAM_CHAT_ID || "").trim();
      if (!token || !chatId) {
        return NextResponse.json({ ok: false, message: "Не заданы TELEGRAM_BOT_TOKEN или TELEGRAM_CHAT_ID" });
      }
      const res = await fetchWithTimeout(`https://api.telegram.org/bot${token}/getMe`, {}, 8000);
      const json = (await res.json()) as { ok?: boolean; result?: { username?: string } };
      if (!res.ok || !json.ok) {
        return NextResponse.json({ ok: false, message: `Telegram HTTP ${res.status}` });
      }
      return NextResponse.json({ ok: true, message: `Бот @${json.result?.username || "bot"} на связи` });
    }
    return NextResponse.json({ ok: true, message: "AQI: используется Sensor.Community / Open-Meteo" });
  } catch (err) {
    return NextResponse.json({
      ok: false,
      message: err instanceof Error ? err.message : String(err),
    });
  }
}
