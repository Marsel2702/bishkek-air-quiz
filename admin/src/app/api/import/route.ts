import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth/guard";
import { processImportPayload } from "@/lib/connectors/csv-import";

const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

const importSchema = z.object({
  target: z.enum(["meta_ads", "ga4", "gsc", "sales", "manual_ad_spend"]),
  format: z.enum(["csv", "json"]).default("csv"),
  content: z.string().min(1).max(MAX_IMPORT_BYTES),
  dryRun: z.boolean().default(true),
  isDemo: z.boolean().default(false),
  fxRateOverride: z.coerce.number().min(10).max(500).optional(),
});

export async function POST(request: NextRequest) {
  const denied = await requireAuth(request);
  if (denied) return denied;

  const rawText = await request.text();
  if (Buffer.byteLength(rawText, "utf8") > MAX_IMPORT_BYTES) {
    return NextResponse.json({ ok: false, error: "Файл превышает лимит 2 MB" }, { status: 413 });
  }

  let body: unknown;
  try {
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json({ ok: false, error: "Некорректный JSON" }, { status: 400 });
  }

  const parsed = importSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Проверьте параметры импорта" }, { status: 400 });
  }

  try {
    const result = await processImportPayload(parsed.data);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Ошибка импорта" },
      { status: 400 },
    );
  }
}
