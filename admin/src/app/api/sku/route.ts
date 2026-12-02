import { NextResponse, type NextRequest } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, isDbConfigured } from "@/db";
import { skuCatalog } from "@/db/schema";
import { SKU_DEFAULTS } from "@/db/sku-defaults";
import { requireAuth } from "@/lib/auth/guard";

const patchSkuSchema = z.object({
  sku: z.string().min(1).max(64),
  listPriceKgs: z.coerce.number().min(0).max(1_000_000).optional(),
  cogsKgs: z.coerce.number().min(0).max(1_000_000).optional(),
  defaultDeliveryKgs: z.coerce.number().min(0).max(100_000).optional(),
  stockCount: z.coerce.number().int().min(0).max(100_000).optional(),
  active: z.boolean().optional(),
});

export async function GET(request: NextRequest) {
  const denied = await requireAuth(request);
  if (denied) return denied;

  if (!isDbConfigured()) {
    return NextResponse.json({
      ok: true,
      dbConfigured: false,
      items: SKU_DEFAULTS,
    });
  }

  const db = getDb();
  let rows = await db.select().from(skuCatalog).orderBy(asc(skuCatalog.sku));
  if (rows.length === 0) {
    for (const item of SKU_DEFAULTS) {
      await db.insert(skuCatalog).values(item).onConflictDoNothing({ target: skuCatalog.sku });
    }
    rows = await db.select().from(skuCatalog).orderBy(asc(skuCatalog.sku));
  }

  return NextResponse.json({ ok: true, dbConfigured: true, items: rows });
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

  const parsed = patchSkuSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Ошибка валидации" }, { status: 400 });
  }

  const db = getDb();
  const [existing] = await db
    .select()
    .from(skuCatalog)
    .where(eq(skuCatalog.sku, parsed.data.sku))
    .limit(1);
  if (!existing) {
    return NextResponse.json({ ok: false, error: "SKU не найден" }, { status: 404 });
  }

  const d = parsed.data;
  const [updated] = await db
    .update(skuCatalog)
    .set({
      listPriceKgs: d.listPriceKgs !== undefined ? d.listPriceKgs.toFixed(2) : existing.listPriceKgs,
      cogsKgs: d.cogsKgs !== undefined ? d.cogsKgs.toFixed(2) : existing.cogsKgs,
      defaultDeliveryKgs:
        d.defaultDeliveryKgs !== undefined ? d.defaultDeliveryKgs.toFixed(2) : existing.defaultDeliveryKgs,
      stockCount: d.stockCount !== undefined ? d.stockCount : existing.stockCount,
      active: d.active !== undefined ? d.active : existing.active,
      updatedAt: new Date(),
    })
    .where(eq(skuCatalog.sku, d.sku))
    .returning();

  return NextResponse.json({ ok: true, item: updated });
}
