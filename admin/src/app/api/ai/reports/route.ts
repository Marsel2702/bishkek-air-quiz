import { NextResponse, type NextRequest } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, isDbConfigured } from "@/db";
import { aiReports } from "@/db/schema";
import { requireAuth } from "@/lib/auth/guard";
import { sendTelegramDigest } from "@/lib/telegram";

export async function GET(request: NextRequest) {
  const denied = await requireAuth(request);
  if (denied) return denied;
  if (!isDbConfigured()) {
    return NextResponse.json({ ok: true, dbConfigured: false, items: [] });
  }

  const isDemo = request.nextUrl.searchParams.get("demo") === "true";
  const rows = await getDb()
    .select()
    .from(aiReports)
    .where(eq(aiReports.isDemo, isDemo))
    .orderBy(desc(aiReports.createdAt))
    .limit(20);

  return NextResponse.json({ ok: true, dbConfigured: true, items: rows });
}

const sendSchema = z.object({
  reportId: z.coerce.number().int().positive(),
});

export async function POST(request: NextRequest) {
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
  const parsed = sendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Некорректный reportId" }, { status: 400 });
  }

  const db = getDb();
  const [report] = await db.select().from(aiReports).where(eq(aiReports.id, parsed.data.reportId)).limit(1);
  if (!report) {
    return NextResponse.json({ ok: false, error: "Отчёт не найден" }, { status: 404 });
  }

  const tgRes = await sendTelegramDigest(`📊 **${report.title}**\n\n${report.markdownBody}`);
  if (tgRes.ok) {
    await db.update(aiReports).set({ sentToTelegram: true }).where(eq(aiReports.id, report.id));
  }
  return NextResponse.json({ ok: tgRes.ok, telegramResult: tgRes }, { status: tgRes.ok ? 200 : 502 });
}

export async function DELETE(request: NextRequest) {
  const denied = await requireAuth(request);
  if (denied) return denied;
  if (!isDbConfigured()) {
    return NextResponse.json({ ok: false, error: "DATABASE_URL не настроен" }, { status: 503 });
  }

  const id = Number(request.nextUrl.searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ ok: false, error: "Некорректный ID" }, { status: 400 });
  }
  await getDb().delete(aiReports).where(eq(aiReports.id, id));
  return NextResponse.json({ ok: true, deletedId: id });
}
