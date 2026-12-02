import { NextResponse, type NextRequest } from "next/server";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";
import { getDb, isDbConfigured } from "@/db";
import { leads } from "@/db/schema";
import { getBishkekTodayIso } from "@/lib/analytics/metrics";
import { requireAuth } from "@/lib/auth/guard";

const createLeadSchema = z.object({
  leadDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  sourceChannel: z.string().min(1).max(64).default("instagram_organic"),
  formSource: z.string().min(1).max(100).default("Ручной ввод"),
  customerName: z.string().max(120).optional().nullable(),
  phone: z.string().max(40).optional().nullable(),
  district: z.string().max(120).optional().nullable(),
  sku: z.string().max(64).optional().nullable(),
  modelName: z.string().max(120).optional().nullable(),
  packageName: z.string().max(80).optional().nullable(),
  quotedAmountKgs: z.coerce.number().min(0).max(1_000_000).optional().nullable(),
  paymentMethod: z.string().max(60).optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
  isDemo: z.boolean().default(false),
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
  const status = searchParams.get("status");

  const conditions = [eq(leads.isDemo, isDemo)];
  if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) conditions.push(gte(leads.leadDate, from));
  if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) conditions.push(lte(leads.leadDate, to));
  if (status && status !== "all") conditions.push(eq(leads.status, status));

  const db = getDb();
  const rows = await db
    .select()
    .from(leads)
    .where(and(...conditions))
    .orderBy(desc(leads.leadDate), desc(leads.id))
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

  const parsed = createLeadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Ошибка валидации" }, { status: 400 });
  }

  const d = parsed.data;
  const db = getDb();
  const [inserted] = await db
    .insert(leads)
    .values({
      leadDate: d.leadDate || getBishkekTodayIso(),
      sourceChannel: d.sourceChannel,
      formSource: d.formSource,
      customerName: d.customerName || null,
      phone: d.phone || null,
      district: d.district || null,
      sku: d.sku || null,
      modelName: d.modelName || null,
      packageName: d.packageName || null,
      quotedAmountKgs: d.quotedAmountKgs != null ? d.quotedAmountKgs.toFixed(2) : null,
      paymentMethod: d.paymentMethod || null,
      notes: d.notes || null,
      status: "new",
      isDemo: d.isDemo,
    })
    .returning();

  return NextResponse.json({ ok: true, item: inserted }, { status: 201 });
}
