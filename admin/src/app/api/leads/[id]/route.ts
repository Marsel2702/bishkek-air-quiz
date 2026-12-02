import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, isDbConfigured } from "@/db";
import { leads } from "@/db/schema";
import { requireAuth } from "@/lib/auth/guard";

const patchLeadSchema = z.object({
  status: z.enum(["new", "contacted", "won", "lost"]).optional(),
  notes: z.string().max(500).optional().nullable(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const denied = await requireAuth(request);
  if (denied) return denied;
  if (!isDbConfigured()) {
    return NextResponse.json({ ok: false, error: "DATABASE_URL не настроен" }, { status: 503 });
  }

  const { id } = await context.params;
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) {
    return NextResponse.json({ ok: false, error: "Некорректный ID" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Некорректный JSON" }, { status: 400 });
  }

  const parsed = patchLeadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Ошибка валидации" }, { status: 400 });
  }

  const db = getDb();
  const [existing] = await db.select().from(leads).where(eq(leads.id, numId)).limit(1);
  if (!existing) {
    return NextResponse.json({ ok: false, error: "Лид не найден" }, { status: 404 });
  }

  const [updated] = await db
    .update(leads)
    .set({
      status: parsed.data.status ?? existing.status,
      notes: parsed.data.notes !== undefined ? parsed.data.notes : existing.notes,
    })
    .where(eq(leads.id, numId))
    .returning();

  return NextResponse.json({ ok: true, item: updated });
}
