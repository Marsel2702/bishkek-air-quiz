import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";
import { getDb, isDbConfigured } from "@/db";
import { sales, skuCatalog } from "@/db/schema";
import { calculateLineItem, getBishkekTodayIso } from "@/lib/analytics/metrics";
import { requireAuth } from "@/lib/auth/guard";

const saleItemSchema = z.object({
  sku: z.string().min(1).max(64),
  productName: z.string().min(1).max(160).optional(),
  packageType: z.string().min(1).max(32).optional(),
  quantity: z.coerce.number().int().min(1).max(100).default(1),
  unitPriceKgs: z.coerce.number().min(0).max(1_000_000),
  discountKgs: z.coerce.number().min(0).max(1_000_000).default(0),
  unitCogsKgs: z.coerce.number().min(0).max(1_000_000).optional(),
});

const createSaleSchema = z.object({
  saleDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  channel: z.string().min(1).max(64).default("direct"),
  utmCampaign: z.string().max(150).optional().nullable(),
  district: z.string().max(120).optional().nullable(),
  paymentMethod: z.string().min(1).max(60).default("MBank"),
  deliveryCostKgs: z.coerce.number().min(0).max(100_000).default(0),
  otherCostKgs: z.coerce.number().min(0).max(100_000).default(0),
  status: z.enum(["completed", "refunded", "cancelled"]).default("completed"),
  leadId: z.coerce.number().int().positive().optional().nullable(),
  customerNote: z.string().max(500).optional().nullable(),
  isDemo: z.boolean().default(false),
  items: z.array(saleItemSchema).min(1).max(20),
});

export async function GET(request: NextRequest) {
  const denied = await requireAuth(request);
  if (denied) return denied;

  if (!isDbConfigured()) {
    return NextResponse.json({ ok: true, dbConfigured: false, items: [] });
  }

  const { searchParams } = request.nextUrl;
  const isDemo = searchParams.get("demo") === "true";
  const from = searchParams.get("from");
  const to = searchParams.get("to");
  const channel = searchParams.get("channel");
  const status = searchParams.get("status");

  const conditions = [eq(sales.isDemo, isDemo)];
  if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) conditions.push(gte(sales.saleDate, from));
  if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) conditions.push(lte(sales.saleDate, to));
  if (channel && channel !== "all") conditions.push(eq(sales.channel, channel));
  if (status && status !== "all") conditions.push(eq(sales.status, status));

  const db = getDb();
  const rows = await db
    .select()
    .from(sales)
    .where(and(...conditions))
    .orderBy(desc(sales.saleDate), desc(sales.id))
    .limit(500);

  return NextResponse.json({ ok: true, dbConfigured: true, items: rows });
}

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

  const parsed = createSaleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Ошибка валидации", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const db = getDb();
  const skuRows = await db.select().from(skuCatalog);
  const skuMap = new Map(skuRows.map((s) => [s.sku, s]));

  const data = parsed.data;
  const saleDate = data.saleDate || getBishkekTodayIso();
  const orderGroupId = `ord-${saleDate.replace(/-/g, "")}-${randomUUID().slice(0, 8)}`;

  const toInsert = data.items.map((item, idx) => {
    const catalogItem = skuMap.get(item.sku);
    const unitCogs = item.unitCogsKgs ?? (catalogItem ? Number(catalogItem.cogsKgs) : 0);
    // Доставку и прочие расходы на заказ назначаем один раз (первой позиции), чтобы не дублировать в сумме заказа
    const deliveryCost = idx === 0 ? data.deliveryCostKgs : 0;
    const otherCost = idx === 0 ? data.otherCostKgs : 0;

    const computed = calculateLineItem({
      quantity: item.quantity,
      unitPriceKgs: item.unitPriceKgs,
      discountKgs: item.discountKgs,
      unitCogsKgs: unitCogs,
      deliveryCostKgs: deliveryCost,
      otherCostKgs: otherCost,
    });

    return {
      orderGroupId,
      saleDate,
      sku: item.sku,
      productName: item.productName || catalogItem?.name || item.sku,
      packageType: item.packageType || catalogItem?.packageType || "base",
      quantity: computed.quantity,
      unitPriceKgs: computed.unitPriceKgs.toFixed(2),
      discountKgs: computed.discountKgs.toFixed(2),
      totalRevenueKgs: computed.totalRevenueKgs.toFixed(2),
      unitCogsKgs: computed.unitCogsKgs.toFixed(2),
      deliveryCostKgs: computed.deliveryCostKgs.toFixed(2),
      otherCostKgs: computed.otherCostKgs.toFixed(2),
      netProfitKgs: computed.netProfitKgs.toFixed(2),
      channel: data.channel,
      utmCampaign: data.utmCampaign || null,
      district: data.district || null,
      paymentMethod: data.paymentMethod,
      status: data.status,
      leadId: data.leadId ?? null,
      customerNote: data.customerNote || null,
      isDemo: data.isDemo,
    };
  });

  const inserted = await db.insert(sales).values(toInsert).returning();
  return NextResponse.json({ ok: true, orderGroupId, items: inserted }, { status: 201 });
}
