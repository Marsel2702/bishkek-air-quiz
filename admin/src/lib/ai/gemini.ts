import { GoogleGenAI } from "@google/genai";
import { asc, eq } from "drizzle-orm";
import { getDb, isDbConfigured } from "@/db";
import { aiChatMessages, aiReports, appSettings } from "@/db/schema";
import { sendTelegramDigest } from "@/lib/telegram";
import { ALLOWED_AI_MODELS, DEFAULT_AI_MODEL, isOpenRouterModel } from "./models";
import { AI_TOOL_DECLARATIONS, executeAiTool } from "./tools";

export const MAX_TOOL_ITERATIONS = 6;
export { ALLOWED_AI_MODELS, DEFAULT_AI_MODEL, isOpenRouterModel };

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

  if (lower.includes("openrouter_api_key")) {
    return {
      code: "MISSING_KEY",
      status: 503,
      message:
        "Ключ OPENROUTER_API_KEY не задан. Добавьте его в admin/.env.local или Environment Variables на Vercel (получить можно бесплатно на openrouter.ai/keys).",
    };
  }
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
        "Превышен лимит запросов (429). Подождите 30–60 секунд или переключите модель (например, на OpenRouter: Авто-роутер Free или gemini-3.5-flash-lite).",
    };
  }
  if (lower.includes("401") || lower.includes("403") || lower.includes("api_key_invalid") || lower.includes("permission")) {
    return {
      code: "INVALID_KEY",
      status: 401,
      message:
        "Неверный или отозванный API-ключ (GEMINI_API_KEY / OPENROUTER_API_KEY). Проверьте переменные окружения.",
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
        "Выбранная модель временно перегружена или недоступна. Переключите на другую модель в селекторе (например, OpenRouter: Авто-роутер Free или gemini-3.5-flash-lite).",
    };
  }
  if (lower.includes("timeout") || lower.includes("abort") || lower.includes("econn")) {
    return {
      code: "TIMEOUT",
      status: 504,
      message: "AI-провайдер не успел ответить за отведённое время. Повторите запрос или сузьте период.",
    };
  }

  return {
    code: "GEMINI_ERROR",
    status: 502,
    message: `Ошибка AI-провайдера: ${raw.slice(0, 220)}`,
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

function getOpenRouterApiKey(): string {
  const apiKey = String(process.env.OPENROUTER_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is not set");
  }
  return apiKey;
}

interface OpenRouterMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_call_id?: string;
  tool_calls?: Array<{
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }>;
}

interface OpenRouterResponse {
  id?: string;
  model?: string;
  choices?: Array<{
    message?: {
      role?: string;
      content?: string | null;
      tool_calls?: Array<{
        id: string;
        type: "function";
        function: { name: string; arguments: string };
      }>;
    };
  }>;
  usage?: { total_tokens?: number };
  error?: { message?: string; code?: number | string };
}

function getOpenRouterTools() {
  return AI_TOOL_DECLARATIONS.map((t) => ({
    type: "function" as const,
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));
}

async function callOpenRouter(params: {
  model: string;
  messages: OpenRouterMessage[];
  includeTools: boolean;
}): Promise<OpenRouterResponse> {
  if (!isOpenRouterModel(params.model)) {
    throw new Error(`Model ${params.model} is not a free OpenRouter model`);
  }
  const apiKey = getOpenRouterApiKey();
  const siteUrl = String(process.env.ADMIN_BASE_URL || "https://aera-admin-one.vercel.app").trim();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120_000);
  try {
    const body: Record<string, unknown> = {
      model: params.model,
      messages: params.messages,
      max_tokens: 4096,
    };
    if (params.includeTools) {
      body.tools = getOpenRouterTools();
      body.tool_choice = "auto";
    }

    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "HTTP-Referer": siteUrl,
        "X-Title": "AERA Bishkek Admin",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const text = await res.text();
    let json: OpenRouterResponse = {};
    try {
      json = JSON.parse(text) as OpenRouterResponse;
    } catch {
      if (!res.ok) throw new Error(`OpenRouter HTTP ${res.status}: ${text.slice(0, 200)}`);
    }
    if (!res.ok || json.error) {
      const msg = json.error?.message || `OpenRouter HTTP ${res.status}`;
      throw new Error(`OpenRouter ${res.status}: ${msg}`);
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

async function runOpenRouterChatTurn(params: {
  model: string;
  message: string;
  sessionId: string;
  systemInstruction: string;
  from: string;
  to: string;
  isDemo: boolean;
  onEvent: (event: AiStreamEvent) => void;
}): Promise<void> {
  try {
    getOpenRouterApiKey();
  } catch (err) {
    params.onEvent({ type: "error", ...classifyGeminiError(err) });
    return;
  }

  // Предзагружаем базовый срез метрик из БД параллельно (~250 мс), чтобы медленные reasoning-модели
  // (например, Nemotron 3 Ultra) могли ответить за 1 проход без 3–4 долгих раундов tool_calls.
  const ctx = { defaultFrom: params.from, defaultTo: params.to, isDemo: params.isDemo };
  const [kpi, channels, meta, skus, leadsPipe] = await Promise.all([
    executeAiTool("get_kpi_summary", {}, ctx).catch(() => ({})),
    executeAiTool("get_channel_romi", {}, ctx).catch(() => ({})),
    executeAiTool("get_meta_campaigns", {}, ctx).catch(() => ({})),
    executeAiTool("get_sku_unit_economics", {}, ctx).catch(() => ({})),
    executeAiTool("get_leads_pipeline", {}, ctx).catch(() => ({})),
  ]);
  const snapshotJson = JSON.stringify({ kpi, channels, meta, skus, leadsPipe }).slice(0, 12_000);

  const enrichedSystem = [
    params.systemInstruction,
    "",
    `Предзагруженные реальные данные из БД за период ${params.from} — ${params.to} (используй их сразу и вызывай инструменты ТОЛЬКО если нужен другой период, SEO-запросы Search Console, GA4-воронка, деплои Vercel или дневная динамика AQI):`,
    snapshotJson,
  ].join("\n");

  const historyMessages: OpenRouterMessage[] = [
    { role: "system", content: enrichedSystem },
  ];

  if (isDbConfigured()) {
    try {
      const rows = await getDb()
        .select({ role: aiChatMessages.role, content: aiChatMessages.content })
        .from(aiChatMessages)
        .where(eq(aiChatMessages.sessionId, params.sessionId))
        .orderBy(asc(aiChatMessages.id))
        .limit(20);
      // Последнее сообщение уже вставлено как user в runAiChatTurn, берём предыдущие (до 12)
      const prev = rows.slice(0, -1).slice(-12);
      for (const r of prev) {
        if (r.role === "user" || r.role === "assistant") {
          historyMessages.push({ role: r.role, content: r.content });
        }
      }
    } catch {
      // non-blocking
    }
  }
  historyMessages.push({ role: "user", content: params.message });

  const toolCallsAudit: Array<{ name: string; args: Record<string, unknown> }> = [];
  let totalTokens = 0;
  let finalModel = params.model;
  let lastId: string | null = null;

  try {
    let response: OpenRouterResponse;
    try {
      response = await callOpenRouter({
        model: params.model,
        messages: historyMessages,
        includeTools: true,
      });
    } catch (firstErr) {
      const msg = firstErr instanceof Error ? firstErr.message.toLowerCase() : "";
      // Если динамическая бесплатная модель временно не поддерживает function calling — подставляем сводку и делаем 1 запрос без tools
      if (msg.includes("tool") || msg.includes("function") || msg.includes("400") || msg.includes("404")) {
        const ctx = { defaultFrom: params.from, defaultTo: params.to, isDemo: params.isDemo };
        const [kpi, channels] = await Promise.all([
          executeAiTool("get_kpi_summary", {}, ctx),
          executeAiTool("get_channel_romi", {}, ctx),
        ]);
        historyMessages[historyMessages.length - 1] = {
          role: "user",
          content: `${params.message}\n\n[Актуальные данные БД за ${params.from}—${params.to}]: ${JSON.stringify({ kpi, channels })}`,
        };
        response = await callOpenRouter({
          model: params.model,
          messages: historyMessages,
          includeTools: false,
        });
      } else {
        throw firstErr;
      }
    }

    if (response.usage?.total_tokens) totalTokens += response.usage.total_tokens;
    if (response.model) finalModel = response.model;
    if (response.id) lastId = response.id;

    for (let iter = 0; iter < MAX_TOOL_ITERATIONS; iter++) {
      const assistantMsg = response.choices?.[0]?.message;
      const calls = assistantMsg?.tool_calls;
      if (!calls || calls.length === 0) break;

      historyMessages.push({
        role: "assistant",
        content: assistantMsg?.content ?? null,
        tool_calls: calls,
      });

      for (const call of calls) {
        let parsedArgs: Record<string, unknown> = {};
        try {
          parsedArgs = call.function.arguments ? JSON.parse(call.function.arguments) : {};
        } catch {
          parsedArgs = {};
        }
        params.onEvent({ type: "tool_start", name: call.function.name, args: parsedArgs });
        toolCallsAudit.push({ name: call.function.name, args: parsedArgs });
        const toolResult = await executeAiTool(call.function.name, parsedArgs, {
          defaultFrom: params.from,
          defaultTo: params.to,
          isDemo: params.isDemo,
        });
        const serialized = JSON.stringify(toolResult);
        params.onEvent({
          type: "tool_done",
          name: call.function.name,
          summary: `Получено ${serialized.length} байт`,
        });
        historyMessages.push({
          role: "tool",
          tool_call_id: call.id,
          content: serialized,
        });
      }

      const isLastAllowed = iter === MAX_TOOL_ITERATIONS - 1;
      response = await callOpenRouter({
        model: params.model,
        messages: historyMessages,
        includeTools: !isLastAllowed,
      });
      if (response.usage?.total_tokens) totalTokens += response.usage.total_tokens;
      if (response.model) finalModel = response.model;
      if (response.id) lastId = response.id;
    }

    const answerText =
      String(response.choices?.[0]?.message?.content || "").trim() ||
      "Не удалось сформировать текстовый ответ. Попробуйте уточнить вопрос.";

    params.onEvent({ type: "text", text: answerText });

    if (isDbConfigured()) {
      try {
        await getDb().insert(aiChatMessages).values({
          sessionId: params.sessionId,
          role: "assistant",
          content: answerText,
          toolCallsJson: toolCallsAudit,
          interactionId: lastId,
          modelUsed: finalModel,
        });
      } catch {
        // non-blocking
      }
    }

    params.onEvent({
      type: "done",
      interactionId: null,
      model: finalModel,
      tokensUsed: totalTokens || null,
    });
  } catch (err) {
    params.onEvent({ type: "error", ...classifyGeminiError(err) });
  }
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

  if (isOpenRouterModel(model)) {
    await runOpenRouterChatTurn({
      model,
      message: params.message,
      sessionId: params.sessionId,
      systemInstruction,
      from: params.from,
      to: params.to,
      isDemo: params.isDemo,
      onEvent: params.onEvent,
    });
    return;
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
  const useOpenRouter = isOpenRouterModel(model);
  const client = useOpenRouter ? null : getGenAiClient();
  if (useOpenRouter) {
    getOpenRouterApiKey();
  }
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

  let markdownBody = "";
  let tokensUsed: number | null = null;
  let interactionId: string | null = null;
  let actualModel = model;

  if (useOpenRouter) {
    const orRes = await callOpenRouter({
      model,
      messages: [
        { role: "system", content: systemInstruction },
        { role: "user", content: auditPrompt },
      ],
      includeTools: false,
    });
    markdownBody = String(orRes.choices?.[0]?.message?.content || "").trim();
    tokensUsed = orRes.usage?.total_tokens ?? null;
    interactionId = orRes.id ?? null;
    if (orRes.model) actualModel = orRes.model;
  } else {
    const interaction = await client!.interactions.create({
      model,
      input: auditPrompt,
      system_instruction: systemInstruction,
      generation_config: {
        thinking_level: model === "gemini-3.5-flash-lite" ? "low" : "medium",
        max_output_tokens: 8192,
      },
    });
    markdownBody = extractTextFromInteraction(interaction);
    tokensUsed = interaction.usage?.total_tokens ?? null;
    interactionId = interaction.id ?? null;
  }

  const title = `AI-аудит ${params.from} — ${params.to}${params.isDemo ? " (Демо)" : ""}`;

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
        modelUsed: actualModel,
        interactionId,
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
      modelUsed: actualModel,
      periodFrom: params.from,
      periodTo: params.to,
      sentToTelegram: Boolean(telegramResult?.ok),
    },
    telegramResult,
  };
}
