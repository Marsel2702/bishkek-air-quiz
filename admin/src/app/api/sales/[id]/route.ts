import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, isDbConfigured } from "@/db";
import { sales } from "@/db/schema";
import { calculateLineItem } from "@/lib/analytics/metrics";
import { requireAuth } from "@/lib/auth/guard";

const patchSaleSchema = z.object({
  saleDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  quantity: z.coerce.number().int().min(1).max(100).optional(),
  unitPriceKgs: z.coerce.number().min(0).max(1_000_000).optional(),
  discountKgs: z.coerce.number().min(0).max(1_000_000).optional(),
  unitCogsKgs: z.coerce.number().min(0).max(1_000_000).optional(),
  deliveryCostKgs: z.coerce.number().min(0).max(100_000).optional(),
  otherCostKgs: z.coerce.number().min(0).max(100_000).optional(),
  channel: z.string().min(1).max(64).optional(),
  district: z.string().max(120).optional().nullable(),
  paymentMethod: z.string().min(1).max(60).optional(),
  status: z.enum(["completed", "refunded", "cancelled"]).optional(),
  customerNote: z.string().max(500).optional().nullable(),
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

  const parsed = patchSaleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Ошибка валидации" }, { status: 400 });
  }

  const db = getDb();
  const existingRows = await db.select().from(sales).where(eq(sales.id, numId)).limit(1);
  const existing = existingRows[0];
  if (!existing) {
    return NextResponse.json({ ok: false, error: "Запись не найдена" }, { status: 404 });
  }

  const d = parsed.data;
  const computed = calculateLineItem({
    quantity: d.quantity ?? existing.quantity,
    unitPriceKgs: d.unitPriceKgs ?? Number(existing.unitPriceKgs),
    discountKgs: d.discountKgs ?? Number(existing.discountKgs),
    unitCogsKgs: d.unitCogsKgs ?? Number(existing.unitCogsKgs),
    deliveryCostKgs: d.deliveryCostKgs ?? Number(existing.deliveryCostKgs),
    otherCostKgs: d.otherCostKgs ?? Number(existing.otherCostKgs),
  });

  const [updated] = await db
    .update(sales)
    .set({
      saleDate: d.saleDate ?? existing.saleDate,
      quantity: computed.quantity,
      unitPriceKgs: computed.unitPriceKgs.toFixed(2),
      discountKgs: computed.discountKgs.toFixed(2),
      totalRevenueKgs: computed.totalRevenueKgs.toFixed(2),
      unitCogsKgs: computed.unitCogsKgs.toFixed(2),
      deliveryCostKgs: computed.deliveryCostKgs.toFixed(2),
      otherCostKgs: computed.otherCostKgs.toFixed(2),
      netProfitKgs: computed.netProfitKgs.toFixed(2),
      channel: d.channel ?? existing.channel,
      district: d.district !== undefined ? d.district : existing.district,
      paymentMethod: d.paymentMethod ?? existing.paymentMethod,
      status: d.status ?? existing.status,
      customerNote: d.customerNote !== undefined ? d.customerNote : existing.customerNote,
    })
    .where(eq(sales.id, numId))
    .returning();

  return NextResponse.json({ ok: true, item: updated });
}

export async function DELETE(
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

  const db = getDb();
  const deleted = await db.delete(sales).where(eq(sales.id, numId)).returning({ id: sales.id });
  if (deleted.length === 0) {
    return NextResponse.json({ ok: false, error: "Запись не найдена" }, { status: 404 });
  }
  return NextResponse.json({ ok: true, deletedId: numId });
}
