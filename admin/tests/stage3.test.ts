import test from "node:test";
import assert from "node:assert/strict";
import {
  ALLOWED_AI_MODELS,
  buildSystemInstruction,
  classifyGeminiError,
  DEFAULT_AI_MODEL,
  formatBishkekDateTime,
  isOpenRouterModel,
  MAX_TOOL_ITERATIONS,
} from "../src/lib/ai/gemini";
import { AI_MODEL_OPTIONS, normalizeAiModel } from "../src/lib/ai/models";
import { buildFallbackPrompts, parsePromptSuggestions } from "../src/lib/ai/suggestions";
import { parseDemoFlag, rowsToExcelCsv } from "../src/lib/export/csv";
import {
  markdownToTelegramHtml,
  sanitizeTelegramHtml,
  splitTelegramChunks,
  toPlainText,
} from "../src/lib/telegram";

test("Telegram sanitizer allows only <b>, <i>, <code>, escapes unsafe tags, and balances unclosed tags", () => {
  const md = "### Заголовок & Итог\n- **AERA Sense** (`AR-6662`): *топ* <script>alert(1)</script> 5 > 3";
  const html = sanitizeTelegramHtml(markdownToTelegramHtml(md));

  assert.ok(html.includes("<b>Заголовок &amp; Итог</b>"));
  assert.ok(html.includes("<b>AERA Sense</b>"));
  assert.ok(html.includes("<code>AR-6662</code>"));
  assert.ok(html.includes("<i>топ</i>"));
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("5 &gt; 3"));

  const unclosed = sanitizeTelegramHtml("<b>Важно <i>очень");
  assert.equal(unclosed, "<b>Важно <i>очень</i></b>");

  const plain = toPlainText(html);
  assert.ok(plain.includes("AERA Sense"));
  assert.ok(!plain.includes("<b>"));
});

test("splitTelegramChunks splits long messages > 4000 chars safely without breaking tags", () => {
  const longPara = `<b>Сводка по каналу:</b> ${"очень длинный текст анализа ".repeat(35)}\n\n`;
  const full = sanitizeTelegramHtml(longPara.repeat(8));
  assert.ok(full.length > 4000);

  const chunks = splitTelegramChunks(full, 4000);
  assert.ok(chunks.length >= 2);
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 4000);
    // У каждого чанка количество открывающих и закрывающих <b> совпадает
    const opens = (chunk.match(/<b>/g) || []).length;
    const closes = (chunk.match(/<\/b>/g) || []).length;
    assert.equal(opens, closes);
  }
});

test("Export CSV adds UTF-8 BOM for Windows Excel and parseDemoFlag defaults strictly to false", () => {
  assert.equal(parseDemoFlag(null), false);
  assert.equal(parseDemoFlag(undefined), false);
  assert.equal(parseDemoFlag("0"), false);
  assert.equal(parseDemoFlag("false"), false);
  assert.equal(parseDemoFlag("true"), true);

  const csv = rowsToExcelCsv([
    { канал: "Meta Ads", выручка: 12500, заметка: 'Комплект "Плюс", Бишкек' },
  ]);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes('"Комплект ""Плюс"", Бишкек"'));
  assert.ok(csv.includes("выручка"));
});

test("AI system instruction embeds Asia/Bishkek date, limits tool loops, and classifies quota/key errors", () => {
  assert.ok(MAX_TOOL_ITERATIONS >= 6 && MAX_TOOL_ITERATIONS <= 8);

  const fixedNow = new Date(Date.UTC(2026, 11, 2, 14, 30, 0)); // 20:30 Bishkek
  const dtStr = formatBishkekDateTime(fixedNow);
  assert.match(dtStr, /^2026-12-02 20:30/);
  assert.match(dtStr, /Asia\/Bishkek/);

  const sys = buildSystemInstruction({
    from: "2026-11-01",
    to: "2026-12-02",
    isDemo: false,
    now: fixedNow,
  });
  assert.ok(sys.includes("2026-12-02 20:30"));
  assert.ok(sys.includes("2026-11-01 — 2026-12-02"));
  assert.ok(sys.includes("БОЕВЫЕ ДАННЫЕ"));

  const qErr = classifyGeminiError(new Error("429 RESOURCE_EXHAUSTED quota exceeded"));
  assert.equal(qErr.status, 429);
  assert.equal(qErr.code, "QUOTA_EXCEEDED");

  const kErr = classifyGeminiError(new Error("401 API_KEY_INVALID"));
  assert.equal(kErr.status, 401);

  const mErr = classifyGeminiError(new Error("503 Model unavailable overloaded"));
  assert.equal(mErr.status, 503);

  const orKeyErr = classifyGeminiError(new Error("OPENROUTER_API_KEY is not set"));
  assert.equal(orKeyErr.status, 503);
  assert.equal(orKeyErr.code, "MISSING_KEY");
});

test("AI model catalog excludes Argon/Neon and allows only free OpenRouter models", () => {
  assert.equal(ALLOWED_AI_MODELS.has("gemini-4-argon"), false);
  assert.equal(ALLOWED_AI_MODELS.has("gemini-4-neon"), false);
  assert.equal(normalizeAiModel("gemini-4-neon"), DEFAULT_AI_MODEL);
  assert.equal(normalizeAiModel("gemini-4-argon"), DEFAULT_AI_MODEL);

  const openRouterModels = AI_MODEL_OPTIONS.filter((m) => m.provider === "openrouter");
  assert.ok(openRouterModels.length >= 2);
  for (const m of openRouterModels) {
    assert.equal(isOpenRouterModel(m.id), true, `Expected ${m.id} to be free OpenRouter`);
  }
  assert.equal(isOpenRouterModel("openai/gpt-4o"), false);
  assert.equal(ALLOWED_AI_MODELS.has("openai/gpt-4o"), false);
});

test("Contextual AI prompt suggestions parser and fallback handle real metrics safely", () => {
  const fromJson = parsePromptSuggestions(
    '```json\n["Почему вырос CPL в Meta Ads?", "Какие SKU дали максимум маржи?", "Как поднять SEO-запрос в ТОП-3?", "Как AQI повлиял на лиды?"]\n```',
  );
  assert.equal(fromJson.length, 4);
  assert.equal(fromJson[0], "Почему вырос CPL в Meta Ads?");

  const fromLines = parsePromptSuggestions(
    "1. Где сейчас максимальный расход в Meta Ads?\n2. Почему нет закрытых продаж по лидам?",
  );
  assert.equal(fromLines.length, 2);

  const fallback = buildFallbackPrompts({
    kpi: { current: { orders: 0, adSpendKgs: 1850, avgAqi: 142 } },
    meta: { campaigns: [{ campaignName: "Reels Smog Test", stopLossTriggered: true }] },
    leadsPipe: { totalLeads: 7 },
    seo: { opportunities: [{ query: "очиститель воздуха бишкек" }] },
  });
  assert.equal(fallback.length, 4);
  assert.ok(fallback[0].includes("Reels Smog Test"));
  assert.ok(fallback[1].includes("7 лидов"));
  assert.ok(fallback[2].includes("очиститель воздуха бишкек"));
  assert.ok(fallback[3].includes("142"));
});
