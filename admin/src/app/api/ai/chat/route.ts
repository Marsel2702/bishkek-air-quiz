import { NextResponse, type NextRequest } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, isDbConfigured } from "@/db";
import { aiChatMessages } from "@/db/schema";
import { resolveDateRange } from "@/lib/analytics/metrics";
import { requireAuth } from "@/lib/auth/guard";
import { runAiChatTurn } from "@/lib/ai/gemini";

export const maxDuration = 300;

const chatSchema = z.object({
  message: z.string().min(1).max(4000),
  sessionId: z.string().min(1).max(120).default("default"),
  previousInteractionId: z.string().max(200).optional().nullable(),
  model: z.string().max(80).optional().nullable(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  isDemo: z.boolean().default(false),
});

export async function GET(request: NextRequest) {
  const denied = await requireAuth(request);
  if (denied) return denied;
  if (!isDbConfigured()) {
    return NextResponse.json({ ok: true, items: [] });
  }

  const sessionId = request.nextUrl.searchParams.get("sessionId") || "default";
  const rows = await getDb()
    .select()
    .from(aiChatMessages)
    .where(eq(aiChatMessages.sessionId, sessionId))
    .orderBy(asc(aiChatMessages.id))
    .limit(100);

  return NextResponse.json({ ok: true, items: rows });
}

export async function POST(request: NextRequest) {
  const denied = await requireAuth(request);
  if (denied) return denied;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Некорректный JSON" }, { status: 400 });
  }

  const parsed = chatSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Введите вопрос" }, { status: 400 });
  }

  const range = resolveDateRange(parsed.data.from, parsed.data.to);
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const sendEvent = (data: unknown) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
      };
      // Периодический SSE-heartbeat каждые 10 сек, чтобы прокси/браузер не обрывали соединение на медленных моделях
      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: ping\n\n`));
        } catch {
          // stream already closed
        }
      }, 10_000);

      try {
        await runAiChatTurn({
          message: parsed.data.message,
          sessionId: parsed.data.sessionId,
          previousInteractionId: parsed.data.previousInteractionId,
          model: parsed.data.model,
          from: range.from,
          to: range.to,
          isDemo: parsed.data.isDemo,
          onEvent: sendEvent,
        });
      } finally {
        clearInterval(heartbeat);
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
