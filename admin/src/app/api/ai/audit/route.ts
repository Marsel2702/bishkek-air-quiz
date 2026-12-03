import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { resolveDateRange } from "@/lib/analytics/metrics";
import { requireAuth } from "@/lib/auth/guard";
import { classifyGeminiError, runPeriodAudit } from "@/lib/ai/gemini";

export const maxDuration = 300;

const auditSchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  isDemo: z.boolean().default(false),
  model: z.string().max(80).optional().nullable(),
  sendToTelegram: z.boolean().default(false),
});

export async function POST(request: NextRequest) {
  const denied = await requireAuth(request);
  if (denied) return denied;

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = auditSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Некорректные параметры аудита" }, { status: 400 });
  }

  const range = resolveDateRange(parsed.data.from, parsed.data.to);

  try {
    const res = await runPeriodAudit({
      from: range.from,
      to: range.to,
      isDemo: parsed.data.isDemo,
      model: parsed.data.model,
      reportType: "manual_audit",
      sendToTelegram: parsed.data.sendToTelegram,
    });
    return NextResponse.json({ ok: true, ...res });
  } catch (err) {
    const classified = classifyGeminiError(err);
    return NextResponse.json(
      { ok: false, code: classified.code, error: classified.message },
      { status: classified.status },
    );
  }
}
