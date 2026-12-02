import { GoogleGenAI } from "@google/genai";
import { eq } from "drizzle-orm";
import { getDb, isDbConfigured } from "@/db";
import { aiChatMessages, aiReports, appSettings } from "@/db/schema";
import { sendTelegramDigest } from "@/lib/telegram";
import { AI_TOOL_DECLARATIONS, executeAiTool } from "./tools";

export const MAX_TOOL_ITERATIONS = 6;
export const DEFAULT_AI_MODEL = "gemini-4-hydrogen";
export const ALLOWED_AI_MODELS = new Set([
  "gemini-4-hydrogen",
  "gemini-4-argon",
  "gemini-4-neon",
  "gemini-3.5-flash-lite",
]);

export type AiStreamEvent =
  | { type: "tool_start"; name: string; args: Record<string, unknown> }
  | { type: "tool_done"; name: string; summary: string }
  | { type: "text"; text: string }
  | { type: "done"; interactionId: string | null; model: string; tokensUsed: number | null }
  | { type: "error"; code: string; status: number; message: string };

export function formatBishkekDateTime(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + 6 * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  const weekdays = ["воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота"];
  const wd = weekdays[shifted.getUTCDay()] || "";
  return (
    `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())} ` +
    `${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())} (${wd}, UTC+6 Asia/Bishkek)`
  );
}

export function buildSystemInstruction(params: {
  from: string;
  to: string;
  isDemo: boolean;
  now?: Date;
}): string {
  const nowStr = formatBishkekDateTime(params.now);
  const modeLabel = params.isDemo ? "ДЕМО-ДАННЫЕ (is_demo = true)" : "БОЕВЫЕ ДАННЫЕ (is_demo = false)";

  return [
    "Ты — старший финансово-маркетинговый AI-аналитик магазина очистителей воздуха AERA Bishkek (@aera.kg, Бишкек).",
    `Текущее локальное время: ${nowStr}.`,
    `Активный период в дашборде: ${params.from} — ${params.to}. Режим данных: ${modeLabel}.`,
    "",
    "Контекст бизнеса AERA Bishkek:",
    "- Линейка: AERA Compact (AR-6614, 3 990 сом), AERA Sense (AR-6662, 5 490 сом / Плюс 6 180 сом), AERA Pro X (AR-669, 7 990 сом / Плюс 8 780 сом) и сменные фильтры HEPA H13.",
    "- Основная валюта учёта: кыргызский сом (KGS); расходы Meta Ads также приходят в USD и конвертируются по курсу на дату синка.",
    "- Главный ориентир стоп-лосса для Meta Ads: цена лида/диалога CPL > 160 сом или трата > 500 сом без лидов.",
    "- Важный локальный фактор: уровень смога в Бишкеке (AQI / PM2.5) сильно влияет на спрос и конверсию.",
    "",
    "Строгие правила:",
    "1. Перед тем как назвать любую цифру, ОБЯЗАТЕЛЬНО вызови нужные read-only инструменты (get_kpi_summary, get_channel_romi, get_meta_campaigns и др.).",
    "2. Никогда не выдумывай и не домысливай числа. Если по инструменту данных за период 0 — прямо скажи об этом.",
    "3. Относительные даты («вчера», «за последнюю неделю», «в этом месяце») считай строго от указанного выше времени Asia/Bishkek.",
    "4. Отвечай по-русски, структурированно (краткий вывод, ключевые цифры, конкретные действия: что отключить, что масштабировать, что улучшить на сайте/SEO).",
  ].join("\n");
}

export function classifyGeminiError(err: unknown): { code: string; status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err || "Unknown error");
  const lower = raw.toLowerCase();

  if (lower.includes("gemini_api_key") || lower.includes("api key not set")) {
    return {
      code: "MISSING_KEY",
      status: 503,
      message: "Ключ GEMINI_API_KEY не задан. Добавьте его в admin/.env.local или переменные проекта на Vercel.",
    };
  }
  if (lower.includes("429") || lower.includes("resource_exhausted") || lower.includes("quota") || lower.includes("rate limit")) {
    return {
      code: "QUOTA_EXCEEDED",
      status: 429,
      message:
        "Превышена квота или лимит запросов Google AI Studio (429). Подождите 30–60 секунд или переключите модель на gemini-3.5-flash-lite.",
    };
  }
  if (lower.includes("401") || lower.includes("403") || lower.includes("api_key_invalid") || lower.includes("permission")) {
    return {
      code: "INVALID_KEY",
      status: 401,
      message: "Неверный или отозванный ключ Google AI Studio (GEMINI_API_KEY). Проверьте настройки в aistudio.google.com.",
    };
  }
  if (
    lower.includes("404") ||
    lower.includes("503") ||
    lower.includes("unavailable") ||
    lower.includes("overloaded") ||
    lower.includes("not found")
  ) {
    return {
      code: "MODEL_UNAVAILABLE",
      status: 503,
      message:
        "Выбранная модель Gemini временно перегружена или недоступна. Попробуйте переключить модель (например, на gemini-4-hydrogen или gemini-3.5-flash-lite).",
    };
  }
  if (lower.includes("timeout") || lower.includes("abort") || lower.includes("econn")) {
    return {
      code: "TIMEOUT",
      status: 504,
      message: "Google AI Studio не успел ответить за отведённое время. Повторите запрос или сузьте период.",
    };
  }

  return {
    code: "GEMINI_ERROR",
    status: 502,
    message: `Ошибка Google AI Studio: ${raw.slice(0, 220)}`,
  };
}

export async function getConfiguredAiModel(override?: string | null): Promise<string> {
  if (override && ALLOWED_AI_MODELS.has(override)) return override;
  if (!isDbConfigured()) return DEFAULT_AI_MODEL;
  try {
    const db = getDb();
    const [row] = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, "ai_model"))
      .limit(1);
    const val = typeof row?.valueJson === "string" ? row.valueJson : "";
    return ALLOWED_AI_MODELS.has(val) ? val : DEFAULT_AI_MODEL;
  } catch {
    return DEFAULT_AI_MODEL;
  }
}

function getGenAiClient(): GoogleGenAI {
  const apiKey = String(process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not set");
  }
  return new GoogleGenAI({ apiKey });
}

interface ExtractedCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

function extractFunctionCalls(steps: unknown[] | undefined): ExtractedCall[] {
  if (!Array.isArray(steps)) return [];
  const calls: ExtractedCall[] = [];
  for (const s of steps) {
    if (s && typeof s === "object" && (s as { type?: string }).type === "function_call") {
      const fc = s as { id?: string; name?: string; arguments?: Record<string, unknown> };
      if (fc.id && fc.name) {
        calls.push({
          id: fc.id,
          name: fc.name,
          arguments: fc.arguments && typeof fc.arguments === "object" ? fc.arguments : {},
        });
      }
    }
  }
  return calls;
}

function extractTextFromInteraction(interaction: {
  output_text?: string;
  steps?: unknown[];
}): string {
  if (interaction.output_text && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  if (!Array.isArray(interaction.steps)) return "";
  const parts: string[] = [];
  for (const step of interaction.steps) {
    if (step && typeof step === "object" && (step as { type?: string }).type === "model_output") {
      const content = (step as { content?: Array<{ type?: string; text?: string }> }).content;
      if (Array.isArray(content)) {
        for (const c of content) {
          if (c?.type === "text" && c.text) parts.push(c.text);
        }
      }
    }
  }
  return parts.join("\n").trim();
}

export async function runAiChatTurn(params: {
  message: string;
  sessionId: string;
  previousInteractionId?: string | null;
  model?: string | null;
  from: string;
  to: string;
  isDemo: boolean;
  onEvent: (event: AiStreamEvent) => void;
}): Promise<void> {
  const model = await getConfiguredAiModel(params.model);
  const systemInstruction = buildSystemInstruction({
    from: params.from,
    to: params.to,
    isDemo: params.isDemo,
  });

  if (isDbConfigured()) {
    try {
      await getDb().insert(aiChatMessages).values({
        sessionId: params.sessionId,
        role: "user",
        content: params.message,
        modelUsed: model,
      });
    } catch {
      // non-blocking
    }
  }

  let client: GoogleGenAI;
  try {
    client = getGenAiClient();
  } catch (err) {
    const classified = classifyGeminiError(err);
    params.onEvent({ type: "error", ...classified });
    return;
  }

  const toolCallsAudit: Array<{ name: string; args: Record<string, unknown> }> = [];
  let totalTokens = 0;

  try {
    let interaction = await client.interactions.create({
      model,
      input: params.message,
      previous_interaction_id: params.previousInteractionId || undefined,
      system_instruction: systemInstruction,
      tools: AI_TOOL_DECLARATIONS as never,
      generation_config: {
        thinking_level: model === "gemini-3.5-flash-lite" ? "low" : "medium",
        max_output_tokens: 8192,
      },
    });
    if (interaction.usage?.total_tokens) totalTokens += interaction.usage.total_tokens;

    for (let iter = 0; iter < MAX_TOOL_ITERATIONS; iter++) {
      const calls = extractFunctionCalls(interaction.steps as unknown[] | undefined);
      if (calls.length === 0) break;

      const resultsInput: Array<{
        type: "function_result";
        call_id: string;
        name: string;
        result: string;
      }> = [];

      for (const call of calls) {
        params.onEvent({ type: "tool_start", name: call.name, args: call.arguments });
        toolCallsAudit.push({ name: call.name, args: call.arguments });
        const toolResult = await executeAiTool(call.name, call.arguments, {
          defaultFrom: params.from,
          defaultTo: params.to,
          isDemo: params.isDemo,
        });
        const serialized = JSON.stringify(toolResult);
        params.onEvent({
          type: "tool_done",
          name: call.name,
          summary: `Получено ${serialized.length} байт`,
        });
        resultsInput.push({
          type: "function_result",
          call_id: call.id,
          name: call.name,
          result: serialized,
        });
      }

      const isLastAllowed = iter === MAX_TOOL_ITERATIONS - 1;
      interaction = await client.interactions.create({
        model,
        previous_interaction_id: interaction.id,
        input: resultsInput as never,
        system_instruction: systemInstruction,
        // На финальной итерации отключаем инструменты, чтобы гарантировать текстовый ответ без зацикливания
        tools: isLastAllowed ? [] : (AI_TOOL_DECLARATIONS as never),
        generation_config: {
          thinking_level: model === "gemini-3.5-flash-lite" ? "low" : "medium",
          max_output_tokens: 8192,
        },
      });
      if (interaction.usage?.total_tokens) totalTokens += interaction.usage.total_tokens;
    }

    const answerText =
      extractTextFromInteraction(interaction) ||
      "Не удалось сформировать текстовый ответ. Попробуйте уточнить вопрос.";

    params.onEvent({ type: "text", text: answerText });

    if (isDbConfigured()) {
      try {
        await getDb().insert(aiChatMessages).values({
          sessionId: params.sessionId,
          role: "assistant",
          content: answerText,
          toolCallsJson: toolCallsAudit,
          interactionId: interaction.id,
          modelUsed: model,
        });
      } catch {
        // non-blocking
      }
    }

    params.onEvent({
      type: "done",
      interactionId: interaction.id,
      model,
      tokensUsed: totalTokens || null,
    });
  } catch (err) {
    const classified = classifyGeminiError(err);
    params.onEvent({ type: "error", ...classified });
  }
}

export async function runPeriodAudit(params: {
  from: string;
  to: string;
  isDemo: boolean;
  model?: string | null;
  reportType?: string;
  sendToTelegram?: boolean;
}) {
  const model = await getConfiguredAiModel(params.model);
  const client = getGenAiClient();
  const ctx = { defaultFrom: params.from, defaultTo: params.to, isDemo: params.isDemo };

  const [kpi, channels, meta, skus, seo, ga4, health, leadsPipe] = await Promise.all([
    executeAiTool("get_kpi_summary", {}, ctx),
    executeAiTool("get_channel_romi", {}, ctx),
    executeAiTool("get_meta_campaigns", {}, ctx),
    executeAiTool("get_sku_unit_economics", {}, ctx),
    executeAiTool("get_seo_opportunities", { limit: 15 }, ctx),
    executeAiTool("get_ga4_funnel", {}, ctx),
    executeAiTool("get_site_health", {}, ctx),
    executeAiTool("get_leads_pipeline", {}, ctx),
  ]);

  const systemInstruction = buildSystemInstruction({
    from: params.from,
    to: params.to,
    isDemo: params.isDemo,
  });

  const auditPrompt = [
    `Подготовь подробный управленческий AI-аудит AERA Bishkek за период ${params.from} — ${params.to}.`,
    "Используй ТОЛЬКО переданный ниже JSON-срез реальных данных из БД:",
    JSON.stringify({ kpi, channels, meta, skus, seo, ga4, health, leadsPipe }),
    "",
    "Формат ответа (Markdown):",
    "### 1. Главные цифры и динамика",
    "### 2. Аномалии и потери бюджета (включая стоп-лосс Meta Ads)",
    "### 3. Что масштабировать (каналы, модели, SKU)",
    "### 4. SEO и скорость сайта",
    "### 5. План действий на следующие 7 дней (3–5 конкретных шагов)",
  ].join("\n");

  const interaction = await client.interactions.create({
    model,
    input: auditPrompt,
    system_instruction: systemInstruction,
    generation_config: {
      thinking_level: model === "gemini-3.5-flash-lite" ? "low" : "medium",
      max_output_tokens: 8192,
    },
  });

  const markdownBody = extractTextFromInteraction(interaction);
  const title = `AI-аудит ${params.from} — ${params.to}${params.isDemo ? " (Демо)" : ""}`;
  const tokensUsed = interaction.usage?.total_tokens ?? null;

  let telegramResult: { ok: boolean; chunksSent: number; usedPlainFallback: boolean; error?: string } | null =
    null;
  if (params.sendToTelegram && markdownBody) {
    telegramResult = await sendTelegramDigest(`📊 **${title}**\n\n${markdownBody}`);
  }

  let savedReport = null;
  if (isDbConfigured()) {
    const [inserted] = await getDb()
      .insert(aiReports)
      .values({
        periodFrom: params.from,
        periodTo: params.to,
        reportType: params.reportType || "manual_audit",
        modelUsed: model,
        interactionId: interaction.id,
        title,
        markdownBody,
        highlightsJson: { kpi },
        tokensUsed,
        sentToTelegram: Boolean(telegramResult?.ok),
        isDemo: params.isDemo,
      })
      .returning();
    savedReport = inserted;
  }

  return {
    report: savedReport ?? {
      id: 0,
      title,
      markdownBody,
      modelUsed: model,
      periodFrom: params.from,
      periodTo: params.to,
      sentToTelegram: Boolean(telegramResult?.ok),
    },
    telegramResult,
  };
}
