"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  Wrench,
} from "lucide-react";
import { useDateRange } from "@/components/DateRangeContext";
import { AI_MODEL_OPTIONS, DEFAULT_AI_MODEL, normalizeAiModel } from "@/lib/ai/models";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  tools?: string[];
}

interface AiReportItem {
  id: number;
  createdAt: string;
  periodFrom: string;
  periodTo: string;
  reportType: string;
  modelUsed: string;
  title: string;
  markdownBody: string;
  sentToTelegram: boolean;
}

const QUICK_PROMPTS = [
  "Где мы теряем бюджет в Meta Ads и что отключить?",
  "Какая модель (Compact, Sense, Pro X) даёт максимум чистой прибыли?",
  "Какие SEO-запросы в Search Console быстрее всего поднять в ТОП-3?",
  "Как уровень смога AQI в Бишкеке влияет на заказы и лиды?",
];

function renderInlineFormatting(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#111312]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code key={idx} className="px-1.5 py-0.5 rounded bg-[#F3F4F3] text-[12px] font-mono">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function SimpleMarkdown({ content }: { content: string }) {
  const lines = String(content || "").split(/\r?\n/);
  return (
    <div className="space-y-1.5 text-[14px] leading-relaxed text-[#111312]">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;
        if (/^#{1,3}\s+/.test(trimmed)) {
          return (
            <h3 key={idx} className="text-[15px] font-bold text-[#111312] pt-2">
              {trimmed.replace(/^#{1,3}\s+/, "")}
            </h3>
          );
        }
        if (/^[-*•]\s+/.test(trimmed)) {
          return (
            <div key={idx} className="flex gap-2 pl-1">
              <span className="text-[#17603A] font-bold">•</span>
              <div>{renderInlineFormatting(trimmed.replace(/^[-*•]\s+/, ""))}</div>
            </div>
          );
        }
        return <p key={idx}>{renderInlineFormatting(trimmed)}</p>;
      })}
    </div>
  );
}

export default function AiAnalystPage() {
  const { from, to, isDemo } = useDateRange();
  const [model, setModel] = useState(DEFAULT_AI_MODEL);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [previousInteractionId, setPreviousInteractionId] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState(() => `chat-${Date.now()}`);
  const [streaming, setStreaming] = useState(false);
  const [activeTools, setActiveTools] = useState<string[]>([]);

  const [reports, setReports] = useState<AiReportItem[]>([]);
  const [selectedReport, setSelectedReport] = useState<AiReportItem | null>(null);
  const [sendToTg, setSendToTg] = useState(false);
  const [auditing, setAuditing] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [quickPrompts, setQuickPrompts] = useState<string[]>(QUICK_PROMPTS);
  const [promptsLoading, setPromptsLoading] = useState(false);
  const [promptsMeta, setPromptsMeta] = useState<{ source: string; model: string | null } | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const loadSuggestions = useCallback(
    async (forceRefresh = false) => {
      setPromptsLoading(true);
      try {
        const qs = new URLSearchParams({
          from,
          to,
          demo: String(isDemo),
        });
        if (forceRefresh) qs.set("refresh", "1");
        const res = await fetch(`/api/ai/suggestions?${qs.toString()}`);
        const json = await res.json();
        if (res.ok && Array.isArray(json.prompts) && json.prompts.length > 0) {
          setQuickPrompts(json.prompts);
          setPromptsMeta({ source: json.source || "fallback", model: json.model || null });
        }
      } catch {
        // keep current prompts
      } finally {
        setPromptsLoading(false);
      }
    },
    [from, to, isDemo],
  );

  const loadReports = useCallback(async () => {
    try {
      const res = await fetch(`/api/ai/reports?demo=${isDemo}`);
      const json = await res.json();
      if (Array.isArray(json.items)) {
        setReports(json.items);
        if (json.items.length > 0 && !selectedReport) {
          setSelectedReport(json.items[0]);
        }
      }
    } catch {
      // ignore
    }
  }, [isDemo, selectedReport]);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d) => {
        if (d?.settings?.ai_model) setModel(normalizeAiModel(String(d.settings.ai_model)));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setSelectedReport(null);
    loadReports();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDemo]);

  useEffect(() => {
    loadSuggestions(false);
  }, [loadSuggestions]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, activeTools]);

  async function sendChatMessage(promptText?: string) {
    const text = (promptText ?? input).trim();
    if (!text || streaming) return;

    setErrorMsg(null);
    setNotice(null);
    if (!promptText) setInput("");

    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: "user", content: text };
    setMessages((prev) => [...prev, userMsg]);
    setStreaming(true);
    setActiveTools([]);

    const usedTools: string[] = [];

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          sessionId,
          previousInteractionId,
          model,
          from,
          to,
          isDemo,
        }),
      });

      if (!res.ok || !res.body) {
        const errJson = await res.json().catch(() => ({}));
        setErrorMsg(errJson.error || `Ошибка ответа сервера (${res.status})`);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let receivedTextOrError = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() || "";

        for (const rawEv of events) {
          const line = rawEv.split("\n").find((l) => l.startsWith("data: "));
          if (!line) continue;
          const ev = JSON.parse(line.slice(6)) as {
            type: string;
            name?: string;
            text?: string;
            interactionId?: string | null;
            message?: string;
          };

          if (ev.type === "tool_start" && ev.name) {
            if (!usedTools.includes(ev.name)) usedTools.push(ev.name);
            setActiveTools([...usedTools]);
          } else if (ev.type === "text" && ev.text) {
            receivedTextOrError = true;
            setMessages((prev) => [
              ...prev,
              {
                id: `a-${Date.now()}`,
                role: "assistant",
                content: ev.text!,
                tools: [...usedTools],
              },
            ]);
          } else if (ev.type === "done") {
            if (ev.interactionId) setPreviousInteractionId(ev.interactionId);
          } else if (ev.type === "error") {
            receivedTextOrError = true;
            setErrorMsg(ev.message || "Ошибка AI-провайдера");
          }
        }
      }

      if (!receivedTextOrError) {
        setErrorMsg(
          "Соединение оборвалось до завершения ответа (таймаут медленной модели). Попробуйте повторить запрос или выбрать более быструю модель (Gemma 4 31B Free или OpenRouter Авто-роутер).",
        );
      }
    } catch {
      setErrorMsg("Сетевая ошибка при обращении к AI-аналитику");
    } finally {
      setStreaming(false);
      setActiveTools([]);
    }
  }

  async function runAudit() {
    setAuditing(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await fetch("/api/ai/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          from,
          to,
          isDemo,
          model,
          sendToTelegram: sendToTg,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || "Не удалось сформировать AI-аудит");
        return;
      }
      if (json.report) {
        setSelectedReport(json.report);
        await loadReports();
      }
      if (sendToTg) {
        if (json.telegramResult?.ok) {
          setNotice("Аудит сохранён и отправлен в Telegram");
        } else {
          setNotice(`Аудит сохранён, но Telegram вернул ошибку: ${json.telegramResult?.error || "не настроен"}`);
        }
      } else {
        setNotice("AI-аудит периода успешно сформирован и сохранён");
      }
    } finally {
      setAuditing(false);
    }
  }

  async function sendReportToTelegram(reportId: number) {
    setErrorMsg(null);
    setNotice(null);
    const res = await fetch("/api/ai/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reportId }),
    });
    const json = await res.json();
    if (res.ok && json.ok) {
      setNotice("Отчёт отправлен в Telegram");
      await loadReports();
    } else {
      setErrorMsg(json.telegramResult?.error || json.error || "Ошибка отправки в Telegram");
    }
  }

  async function deleteReport(id: number) {
    const res = await fetch(`/api/ai/reports?id=${id}`, { method: "DELETE" });
    if (res.ok) {
      if (selectedReport?.id === id) setSelectedReport(null);
      await loadReports();
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight">AI-Аналитик (Gemini & OpenRouter Free)</h1>
          <p className="text-[14px] text-[#575C59]">
            Диалог поверх реальных метрик ({from} — {to}, {isDemo ? "демо-режим" : "боевые данные"}) и аудит периода
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={model}
            onChange={(e) => {
              setModel(e.target.value);
              setPreviousInteractionId(null);
            }}
            className="border border-[#E1E4E2] rounded-[10px] px-3 py-2 text-[13px] bg-white"
            aria-label="Модель AI"
          >
            <optgroup label="Google AI Studio">
              {AI_MODEL_OPTIONS.filter((m) => m.provider === "gemini").map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </optgroup>
            <optgroup label="OpenRouter (Бесплатные)">
              {AI_MODEL_OPTIONS.filter((m) => m.provider === "openrouter").map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </optgroup>
          </select>
          <button
            type="button"
            onClick={() => {
              setMessages([]);
              setPreviousInteractionId(null);
              setSessionId(`chat-${Date.now()}`);
            }}
            className="aera-btn-outline px-3 py-2 text-[13px] cursor-pointer"
          >
            Новый чат
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-[10px] border border-[#17603A]/30 bg-[#EEF5F0] px-4 py-2.5 text-[13px] text-[#17603A] flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-[10px] border border-[#A70E1C]/30 bg-[#FDF2F3] px-4 py-2.5 text-[13px] text-[#A70E1C] flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Левая колонка: чат */}
        <div className="xl:col-span-7 aera-card flex flex-col min-h-[540px] max-h-[720px]">
          <div className="p-4 border-b border-[#E1E4E2] flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-[15px]">
              <Sparkles className="h-4 w-4 text-[#17603A]" />
              <span>Чат по метрикам бизнеса</span>
            </div>
            <span className="text-[12px] text-[#575C59]">{model}</span>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.length === 0 && (
              <div className="space-y-3">
                <p className="text-[13px] text-[#575C59]">
                  Задайте любой вопрос о продажах, рекламе Meta Ads, трафике GA4, позициях в Google или влиянии смога AQI —
                  модель сама запросит нужные цифры из вашей БД и посчитает ответ.
                </p>
                <div className="flex items-center justify-between gap-2 text-[12px] text-[#575C59]">
                  <span>
                    {promptsLoading
                      ? "Подбираем актуальные вопросы по метрикам (OpenRouter Free)…"
                      : promptsMeta?.source === "openrouter_free"
                        ? `Актуальные вопросы по вашим данным · OpenRouter Free${promptsMeta.model ? ` (${promptsMeta.model})` : ""}`
                        : "Актуальные вопросы по текущему периоду"}
                  </span>
                  <button
                    type="button"
                    onClick={() => loadSuggestions(true)}
                    disabled={promptsLoading || streaming}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-[8px] border border-[#E1E4E2] bg-white hover:bg-[#F3F4F3] text-[12px] text-[#111312] cursor-pointer disabled:opacity-50"
                    title="Сгенерировать новые вопросы по текущим данным"
                  >
                    <RefreshCw className={`h-3 w-3 ${promptsLoading ? "animate-spin" : ""}`} />
                    <span>Обновить</span>
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {quickPrompts.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendChatMessage(q)}
                      disabled={streaming}
                      className="text-left px-3 py-2 rounded-[10px] border border-[#E1E4E2] bg-[#F3F4F3]/70 hover:bg-[#EEF5F0] text-[13px] cursor-pointer transition-colors"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
              >
                {m.tools && m.tools.length > 0 && (
                  <div className="flex flex-wrap gap-1 mb-1.5">
                    {m.tools.map((t) => (
                      <span
                        key={t}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EEF5F0] text-[#17603A] text-[11px] font-medium"
                      >
                        <Wrench className="h-3 w-3" />
                        {t}
                      </span>
                    ))}
                  </div>
                )}
                <div
                  className={`max-w-[92%] rounded-[12px] px-4 py-3 ${
                    m.role === "user"
                      ? "bg-[#17603A] text-white text-[14px]"
                      : "bg-[#F3F4F3] border border-[#E1E4E2]"
                  }`}
                >
                  {m.role === "user" ? m.content : <SimpleMarkdown content={m.content} />}
                </div>
              </div>
            ))}

            {streaming && (
              <div className="text-[13px] text-[#575C59] flex flex-wrap items-center gap-2">
                <span>Gemini анализирует данные...</span>
                {activeTools.map((t) => (
                  <span key={t} className="px-2 py-0.5 rounded-full bg-[#EEF5F0] text-[#17603A] text-[11px]">
                    {t}
                  </span>
                ))}
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendChatMessage();
            }}
            className="p-3 border-t border-[#E1E4E2] flex gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Спросите про ROMI, креативы, SKU или SEO..."
              className="aera-input flex-1"
              disabled={streaming}
            />
            <button
              type="submit"
              disabled={streaming || !input.trim()}
              className="aera-btn-primary px-4 py-2 text-[13px] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Отправить</span>
            </button>
          </form>
        </div>

        {/* Правая колонка: аудит и архив */}
        <div className="xl:col-span-5 space-y-4">
          <div className="aera-card p-4 space-y-3">
            <h2 className="font-bold text-[16px]">Автоматический AI-аудит периода</h2>
            <p className="text-[13px] text-[#575C59]">
              Собирает данные со всех 9 срезов (выручка, Meta Ads, GA4, GSC, Vercel, AQI, лиды) и формирует план на 7 дней.
            </p>
            <label className="flex items-center gap-2 text-[13px] cursor-pointer">
              <input
                type="checkbox"
                checked={sendToTg}
                onChange={(e) => setSendToTg(e.target.checked)}
              />
              <span>Сразу отправить сводку в Telegram</span>
            </label>
            <button
              type="button"
              onClick={runAudit}
              disabled={auditing}
              className="w-full aera-btn-primary py-2.5 text-[13px] cursor-pointer"
            >
              {auditing ? "Формируем аудит..." : `Сделать AI-аудит (${from} — ${to})`}
            </button>
          </div>

          <div className="aera-card p-4 space-y-3">
            <h2 className="font-bold text-[16px] flex items-center gap-2">
              <FileText className="h-4 w-4 text-[#17603A]" />
              <span>История отчётов ({reports.length})</span>
            </h2>
            <div className="space-y-2 max-h-[200px] overflow-y-auto">
              {reports.length === 0 ? (
                <div className="text-[13px] text-[#575C59]">Сохранённых AI-отчётов пока нет</div>
              ) : (
                reports.map((r) => (
                  <div
                    key={r.id}
                    onClick={() => setSelectedReport(r)}
                    className={`p-2.5 rounded-[10px] border cursor-pointer flex items-center justify-between gap-2 ${
                      selectedReport?.id === r.id
                        ? "border-[#17603A] bg-[#EEF5F0]"
                        : "border-[#E1E4E2] hover:bg-[#F3F4F3]"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold truncate">{r.title}</div>
                      <div className="text-[11px] text-[#575C59]">
                        {r.modelUsed} • {r.sentToTelegram ? "В Telegram ✓" : "Только в панели"}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteReport(r.id);
                      }}
                      className="p-1 text-[#575C59] hover:text-[#A70E1C]"
                      aria-label="Удалить отчёт"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            {selectedReport && (
              <div className="pt-3 border-t border-[#E1E4E2] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[13px] font-bold">{selectedReport.title}</div>
                  <button
                    type="button"
                    onClick={() => sendReportToTelegram(selectedReport.id)}
                    className="aera-btn-outline px-2.5 py-1 text-[12px] cursor-pointer shrink-0"
                  >
                    В Telegram
                  </button>
                </div>
                <div className="max-h-[300px] overflow-y-auto pr-1">
                  <SimpleMarkdown content={selectedReport.markdownBody} />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
