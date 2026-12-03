import { formatBishkekDateTime } from "./gemini";
import { executeAiTool } from "./tools";

export const DEFAULT_QUICK_PROMPTS = [
  "Где мы теряем бюджет в Meta Ads и что отключить?",
  "Какая модель (Compact, Sense, Pro X) даёт максимум чистой прибыли?",
  "Какие SEO-запросы в Search Console быстрее всего поднять в ТОП-3?",
  "Как уровень смога AQI в Бишкеке влияет на заказы и лиды?",
];

interface CachedSuggestions {
  prompts: string[];
  source: "openrouter_free" | "fallback";
  model: string | null;
  expiresAt: number;
}

const CACHE_TTL_MS = 10 * 60 * 1000;
const suggestionsCache = new Map<string, CachedSuggestions>();

export function parsePromptSuggestions(rawText: string): string[] {
  const cleaned = String(rawText || "").trim();
  if (!cleaned) return [];

  // 1. Try JSON array extraction (even inside ```json ... ``` fences)
  const fenced = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const arrayMatch = fenced.match(/\[[\s\S]*\]/);
  if (arrayMatch) {
    try {
      const parsed = JSON.parse(arrayMatch[0]);
      if (Array.isArray(parsed)) {
        const items = parsed
          .map((item) => String(item || "").trim().replace(/^[-•\d.)\s]+/, ""))
          .filter((q) => q.length >= 12 && q.length <= 140);
        if (items.length >= 2) {
          return Array.from(new Set(items)).slice(0, 4);
        }
      }
    } catch {
      // fall through to line parsing
    }
  }

  // 2. Fallback: numbered or bulleted lines ending with "?"
  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^[-*•\d.)\s]+/, "").replace(/^["«]|["»]$/g, "").trim())
    .filter((l) => l.length >= 12 && l.length <= 140 && l.includes("?"));

  return Array.from(new Set(lines)).slice(0, 4);
}

export function buildFallbackPrompts(snapshot: {
  kpi?: Record<string, unknown>;
  meta?: Record<string, unknown>;
  leadsPipe?: Record<string, unknown>;
  seo?: Record<string, unknown>;
}): string[] {
  const out: string[] = [];

  const cur = (snapshot.kpi?.current ?? {}) as Record<string, unknown>;
  const orders = Number(cur.orders || 0);
  const adSpend = Number(cur.adSpendKgs || 0);
  const avgAqi = cur.avgAqi !== null && cur.avgAqi !== undefined ? Number(cur.avgAqi) : null;

  const campaigns = Array.isArray(snapshot.meta?.campaigns)
    ? (snapshot.meta.campaigns as Array<{ campaignName?: string; stopLossTriggered?: boolean; spendKgs?: number }>)
    : [];
  const stopLossCamp = campaigns.find((c) => c.stopLossTriggered);

  if (stopLossCamp?.campaignName) {
    out.push(`Почему в кампании «${stopLossCamp.campaignName.slice(0, 38)}» сработал стоп-лосс CPL и что отключить?`);
  } else if (adSpend > 0) {
    out.push(`Как снизить CPL в Meta Ads при текущем расходе ${Math.round(adSpend).toLocaleString("ru-RU")} сом?`);
  } else {
    out.push("Где мы теряем бюджет в Meta Ads и какие креативы масштабировать?");
  }

  const leadsTotal = Number(snapshot.leadsPipe?.totalLeads || 0);
  if (orders === 0 && leadsTotal > 0) {
    out.push(`У нас ${leadsTotal} лидов без закрытых продаж — на каком этапе воронки теряем клиентов?`);
  } else if (orders > 0) {
    out.push("Какая модель (Compact, Sense, Pro X) дала максимум чистой прибыли за период?");
  } else {
    out.push("Какой план действий по трафику и продажам даст первые заказы на этой неделе?");
  }

  const seoOpps = Array.isArray(snapshot.seo?.opportunities)
    ? (snapshot.seo.opportunities as Array<{ query?: string }>)
    : [];
  if (seoOpps[0]?.query) {
    out.push(`Как быстрее вывести запрос «${seoOpps[0].query.slice(0, 36)}» из Search Console в ТОП-3?`);
  } else {
    out.push("Какие страницы и запросы в Google Search Console и GA4 дадут быстрый рост трафика?");
  }

  if (avgAqi !== null && avgAqi > 0) {
    out.push(`Средний AQI в Бишкеке ${Math.round(avgAqi)} — как усилить рекламу и офферы под текущий смог?`);
  } else {
    out.push("Как уровень смога AQI в Бишкеке и скорость сайта влияют на конверсию в лид?");
  }

  return out.slice(0, 4);
}

export async function generateContextualPrompts(params: {
  from: string;
  to: string;
  isDemo: boolean;
  forceRefresh?: boolean;
}): Promise<{
  prompts: string[];
  source: "openrouter_free" | "fallback";
  model: string | null;
  cached: boolean;
}> {
  const cacheKey = `${params.from}:${params.to}:${params.isDemo ? "demo" : "live"}`;
  const now = Date.now();
  const cached = suggestionsCache.get(cacheKey);
  if (!params.forceRefresh && cached && cached.expiresAt > now) {
    return {
      prompts: cached.prompts,
      source: cached.source,
      model: cached.model,
      cached: true,
    };
  }

  const ctx = { defaultFrom: params.from, defaultTo: params.to, isDemo: params.isDemo };
  const [kpi, channels, meta, skus, seo, leadsPipe] = await Promise.all([
    executeAiTool("get_kpi_summary", {}, ctx).catch(() => ({})),
    executeAiTool("get_channel_romi", {}, ctx).catch(() => ({})),
    executeAiTool("get_meta_campaigns", {}, ctx).catch(() => ({})),
    executeAiTool("get_sku_unit_economics", {}, ctx).catch(() => ({})),
    executeAiTool("get_seo_opportunities", { limit: 6 }, ctx).catch(() => ({})),
    executeAiTool("get_leads_pipeline", {}, ctx).catch(() => ({})),
  ]);

  const snapshot = {
    kpi: kpi as Record<string, unknown>,
    channels: channels as Record<string, unknown>,
    meta: meta as Record<string, unknown>,
    skus: skus as Record<string, unknown>,
    seo: seo as Record<string, unknown>,
    leadsPipe: leadsPipe as Record<string, unknown>,
  };

  const fallbackPrompts = buildFallbackPrompts(snapshot);
  const apiKey = String(process.env.OPENROUTER_API_KEY || "").trim();

  if (!apiKey) {
    return {
      prompts: fallbackPrompts,
      source: "fallback",
      model: null,
      cached: false,
    };
  }

  const siteUrl = String(process.env.ADMIN_BASE_URL || "https://aera-admin-one.vercel.app").trim();
  const nowStr = formatBishkekDateTime();

  const prompt = [
    `Ты — AI-аналитик магазина очистителей воздуха AERA Bishkek (@aera.kg, Бишкек). Время: ${nowStr}.`,
    `Период дашборда: ${params.from} — ${params.to} (${params.isDemo ? "демо" : "боевые данные"}).`,
    "Ниже — актуальный JSON-срез метрик проекта из БД:",
    JSON.stringify(snapshot).slice(0, 9000),
    "",
    "Сформулируй РОВНО 4 коротких, острых и полезных вопроса на русском языке (по 45–105 символов каждый), которые владельцу AERA Bishkek стоит задать AI-аналитику прямо сейчас, исходя из реальных цифр выше (конкретные кампании, CPL/стоп-лосс, SKU, трафик GA4, запросы GSC, лиды, AQI).",
    "Если по какому-то разделу данных пока 0 — не выдумывай цифры, а предложи практичный вопрос по тому, где данные есть, или как разогнать этот канал.",
    'Верни ТОЛЬКО валидный JSON-массив из 4 строк без пояснений: ["Вопрос 1?", "Вопрос 2?", "Вопрос 3?", "Вопрос 4?"]',
  ].join("\n");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 24_000);
  try {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "HTTP-Referer": siteUrl,
        "X-Title": "AERA Bishkek Admin",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "openrouter/free",
        messages: [{ role: "user", content: prompt }],
        max_tokens: 2048,
        temperature: 0.4,
      }),
      signal: controller.signal,
    });

    if (res.ok) {
      const json = (await res.json()) as {
        model?: string;
        choices?: Array<{ message?: { content?: string | null } }>;
      };
      const content = String(json.choices?.[0]?.message?.content || "").trim();
      const parsed = parsePromptSuggestions(content);
      if (parsed.length >= 2) {
        const result: CachedSuggestions = {
          prompts: parsed,
          source: "openrouter_free",
          model: json.model || "openrouter/free",
          expiresAt: now + CACHE_TTL_MS,
        };
        suggestionsCache.set(cacheKey, result);
        return {
          prompts: result.prompts,
          source: result.source,
          model: result.model,
          cached: false,
        };
      }
    }
  } catch {
    // fallback below
  } finally {
    clearTimeout(timer);
  }

  return {
    prompts: fallbackPrompts.length > 0 ? fallbackPrompts : DEFAULT_QUICK_PROMPTS,
    source: "fallback",
    model: null,
    cached: false,
  };
}
