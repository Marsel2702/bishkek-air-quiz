import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, isDbConfigured } from "@/db";
import { leads, sales, skuCatalog } from "@/db/schema";
import { calculateLineItem, getBishkekTodayIso } from "@/lib/analytics/metrics";
import { requireAuth } from "@/lib/auth/guard";

const convertSchema = z.object({
  saleDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  sku: z.string().min(1).max(64).optional(),
  quantity: z.coerce.number().int().min(1).max(50).default(1),
  unitPriceKgs: z.coerce.number().min(0).max(1_000_000).optional(),
  deliveryCostKgs: z.coerce.number().min(0).max(100_000).optional(),
  paymentMethod: z.string().min(1).max(60).optional(),
  channel: z.string().min(1).max(64).optional(),
});

export async function POST(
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

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = convertSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Ошибка валидации" }, { status: 400 });
  }

  const db = getDb();
  const [lead] = await db.select().from(leads).where(eq(leads.id, numId)).limit(1);
  if (!lead) {
    return NextResponse.json({ ok: false, error: "Лид не найден" }, { status: 404 });
  }

  const targetSku = parsed.data.sku || lead.sku || "AR-6662";
  const [skuRow] = await db.select().from(skuCatalog).where(eq(skuCatalog.sku, targetSku)).limit(1);

  const unitPrice =
    parsed.data.unitPriceKgs ??
    (lead.quotedAmountKgs ? Number(lead.quotedAmountKgs) : skuRow ? Number(skuRow.listPriceKgs) : 5490);
  const unitCogs = skuRow ? Number(skuRow.cogsKgs) : 0;
  const delivery = parsed.data.deliveryCostKgs ?? (skuRow ? Number(skuRow.defaultDeliveryKgs) : 200);

  const computed = calculateLineItem({
    quantity: parsed.data.quantity,
    unitPriceKgs: unitPrice,
    discountKgs: 0,
    unitCogsKgs: unitCogs,
    deliveryCostKgs: delivery,
    otherCostKgs: 0,
  });

  const saleDate = parsed.data.saleDate || getBishkekTodayIso();
  const orderGroupId = `ord-${saleDate.replace(/-/g, "")}-${randomUUID().slice(0, 8)}`;

  const [createdSale] = await db
    .insert(sales)
    .values({
      orderGroupId,
      saleDate,
      sku: targetSku,
      productName: skuRow?.name || lead.modelName || targetSku,
      packageType: skuRow?.packageType || "base",
      quantity: computed.quantity,
      unitPriceKgs: computed.unitPriceKgs.toFixed(2),
      discountKgs: "0.00",
      totalRevenueKgs: computed.totalRevenueKgs.toFixed(2),
      unitCogsKgs: computed.unitCogsKgs.toFixed(2),
      deliveryCostKgs: computed.deliveryCostKgs.toFixed(2),
      otherCostKgs: "0.00",
      netProfitKgs: computed.netProfitKgs.toFixed(2),
      channel: parsed.data.channel || lead.sourceChannel || "direct",
      utmCampaign: lead.utmCampaign || null,
      district: lead.district || null,
      paymentMethod: parsed.data.paymentMethod || lead.paymentMethod || "MBank",
      status: "completed",
      leadId: lead.id,
      customerNote: lead.customerName ? `Конверсия лида: ${lead.customerName}` : null,
      isDemo: lead.isDemo,
    })
    .returning();

  const [updatedLead] = await db
    .update(leads)
    .set({
      status: "won",
      saleGroupId: orderGroupId,
    })
    .where(eq(leads.id, lead.id))
    .returning();

  return NextResponse.json({ ok: true, sale: createdSale, lead: updatedLead }, { status: 201 });
}
