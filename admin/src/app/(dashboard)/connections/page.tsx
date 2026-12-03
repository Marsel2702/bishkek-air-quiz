"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Database, RefreshCw, Trash2, Upload, AlertCircle } from "lucide-react";
import { useDateRange } from "@/components/DateRangeContext";
import { AI_MODEL_OPTIONS, normalizeAiModel } from "@/lib/ai/models";

interface IntegrationItem {
  id: string;
  name: string;
  configured: boolean;
  canSync: boolean;
  envHint: string;
  lastRun: {
    status: string;
    rowsUpserted: number;
    errorMessage: string | null;
    finishedAt: string | null;
  } | null;
}

interface SyncRunItem {
  id: number;
  platform: string;
  triggerType: string;
  status: string;
  rowsUpserted: number;
  errorMessage: string | null;
  startedAt: string;
}

export default function ConnectionsPage() {
  const { from, to, isDemo, setIsDemo } = useDateRange();
  const [integrations, setIntegrations] = useState<IntegrationItem[]>([]);
  const [recentRuns, setRecentRuns] = useState<SyncRunItem[]>([]);
  const [webEventsCount, setWebEventsCount] = useState(0);
  const [dbConfigured, setDbConfigured] = useState(false);

  const [usdRate, setUsdRate] = useState("87.5");
  const [cplStopLoss, setCplStopLoss] = useState("160");
  const [aiModel, setAiModel] = useState("gemini-4-hydrogen");
  const [telegramDigest, setTelegramDigest] = useState(false);

  // CSV/JSON импорт
  const [importTarget, setImportTarget] = useState<"meta_ads" | "ga4" | "gsc" | "sales" | "manual_ad_spend">("meta_ads");
  const [importFormat, setImportFormat] = useState<"csv" | "json">("csv");
  const [importContent, setImportContent] = useState("");
  const [importPreview, setImportPreview] = useState<{
    totalRows: number;
    validRows: number;
    importedRows: number;
    preview: Array<Record<string, unknown>>;
    errors: Array<{ row: number; message: string }>;
  } | null>(null);

  const [message, setMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [statusRes, settingsRes] = await Promise.all([
        fetch("/api/sync/status"),
        fetch("/api/settings"),
      ]);
      const statusJson = await statusRes.json();
      const settingsJson = await settingsRes.json();

      if (Array.isArray(statusJson.integrations)) setIntegrations(statusJson.integrations);
      if (Array.isArray(statusJson.recentRuns)) setRecentRuns(statusJson.recentRuns);
      if (typeof statusJson.webEventsCount === "number") setWebEventsCount(statusJson.webEventsCount);

      setDbConfigured(Boolean(settingsJson?.dbConfigured));
      if (settingsJson?.settings) {
        if (settingsJson.settings.usd_kgs_rate != null) setUsdRate(String(settingsJson.settings.usd_kgs_rate));
        if (settingsJson.settings.cpl_stop_loss_kgs != null) setCplStopLoss(String(settingsJson.settings.cpl_stop_loss_kgs));
        if (settingsJson.settings.ai_model) setAiModel(normalizeAiModel(String(settingsJson.settings.ai_model)));
        setTelegramDigest(Boolean(settingsJson.settings.telegram_digest_enabled));
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleTest(platform: string) {
    setBusy(true);
    setMessage(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/sync/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform }),
      });
      const data = await res.json();
      if (data.ok) setMessage(`${platform}: ${data.message}`);
      else setErrorMsg(`${platform}: ${data.message || "Ошибка проверки"}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleSync(platform: string) {
    setBusy(true);
    setMessage(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/sync/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform, from, to }),
      });
      const data = await res.json();
      const results = (data.results || []) as Array<{ platform: string; status: string; message?: string; error?: string }>;
      const errs = results.filter((r) => r.status === "error");
      if (errs.length > 0) {
        setErrorMsg(errs.map((e) => `${e.platform}: ${e.error}`).join("; "));
      }
      const okMsgs = results
        .filter((r) => r.status !== "error")
        .map((r) => `${r.platform}: ${r.message || r.status}`);
      if (okMsgs.length > 0) setMessage(okMsgs.join(" | "));
      await loadAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.name.toLowerCase().endsWith(".json")) setImportFormat("json");
    else setImportFormat("csv");
    const text = await file.text();
    setImportContent(text);
    setImportPreview(null);
  }

  async function runImport(dryRun: boolean) {
    setBusy(true);
    setMessage(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target: importTarget,
          format: importFormat,
          content: importContent,
          dryRun,
          isDemo,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Ошибка импорта");
        return;
      }
      setImportPreview(data);
      if (!dryRun) {
        setMessage(`Импортировано ${data.importedRows} из ${data.totalRows} строк в ${importTarget}`);
        await loadAll();
      }
    } finally {
      setBusy(false);
    }
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          usd_kgs_rate: Number(usdRate),
          cpl_stop_loss_kgs: Number(cplStopLoss),
          ai_model: aiModel,
          telegram_digest_enabled: telegramDigest,
        }),
      });
      if (res.ok) setMessage("Настройки сохранены");
    } finally {
      setBusy(false);
    }
  }

  async function seedDemo() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/demo", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        setIsDemo(true);
        setMessage(`Загружено 30 дней демо-данных (${data.seeded?.orders ?? 0} заказов)`);
      }
    } finally {
      setBusy(false);
    }
  }

  async function clearDemo() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/demo", { method: "DELETE" });
      if (res.ok) {
        setIsDemo(false);
        setMessage("Все демо-данные (is_demo = true) удалены. Боевые записи не затронуты.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight">Подключения и Импорт</h1>
          <p className="text-[14px] text-[#575C59]">
            Диагностика API-ключей, ручной запуск синхронизации ({from} — {to}), CSV/JSON импорт и настройки
          </p>
        </div>
        <button
          type="button"
          onClick={() => handleSync("all")}
          disabled={busy}
          className="aera-btn-primary px-4 py-2 text-[13px] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} />
          <span>Синхронизировать все платформы</span>
        </button>
      </div>

      {message && (
        <div className="rounded-[10px] border border-[#17603A]/30 bg-[#EEF5F0] px-4 py-2.5 text-[13px] text-[#17603A] flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-[10px] border border-[#A70E1C]/30 bg-[#FDF2F3] px-4 py-2.5 text-[13px] text-[#A70E1C] flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Карточки интеграций */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        {integrations.map((item) => (
          <div key={item.id} className="aera-card p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-[14px]">{item.name}</div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                    item.configured ? "bg-[#EEF5F0] text-[#17603A]" : "bg-[#F3F4F3] text-[#575C59]"
                  }`}
                >
                  {item.configured ? "Готов" : "Нужен ключ"}
                </span>
              </div>
              <div className="text-[11px] text-[#575C59] break-all">{item.envHint}</div>
              {item.lastRun && (
                <div className="text-[11px] text-[#575C59] pt-1">
                  Последний синк: <strong>{item.lastRun.status}</strong> ({item.lastRun.rowsUpserted} стр.)
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleTest(item.id)}
                disabled={busy}
                className="aera-btn-outline px-2.5 py-1.5 text-[12px] flex-1 cursor-pointer"
              >
                Тест
              </button>
              {item.canSync && (
                <button
                  type="button"
                  onClick={() => handleSync(item.id)}
                  disabled={busy || !item.configured}
                  className="aera-btn-primary px-2.5 py-1.5 text-[12px] flex-1 cursor-pointer"
                >
                  Синк
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* CSV / JSON Импорт */}
      <div className="aera-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[16px] font-bold flex items-center gap-2">
              <Upload className="h-4 w-4 text-[#17603A]" />
              <span>CSV / JSON импорт (резервная загрузка)</span>
            </h2>
            <p className="text-[13px] text-[#575C59]">
              Загрузите экспорт из Meta Ads Manager, Google Search Console, GA4 или таблицы продаж ({isDemo ? "в демо" : "в боевую БД"}).
            </p>
          </div>
          <input type="file" accept=".csv,.json,.txt" onChange={handleImportFile} className="text-[13px]" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[12px] text-[#575C59] mb-1">Назначение данных</label>
            <select
              value={importTarget}
              onChange={(e) => setImportTarget(e.target.value as typeof importTarget)}
              className="aera-input"
            >
              <option value="meta_ads">Meta Ads (date_start, campaign_name, spend, clicks, leads)</option>
              <option value="gsc">Google Search Console (date, query, page, clicks, impressions, position)</option>
              <option value="ga4">Google Analytics 4 (date, source_medium, sessions, generate_lead)</option>
              <option value="sales">Продажи (sale_date, sku, quantity, unit_price_kgs, channel)</option>
              <option value="manual_ad_spend">Прочие расходы (date, platform, campaign_name, spend_kgs)</option>
            </select>
          </div>
          <div>
            <label className="block text-[12px] text-[#575C59] mb-1">Формат</label>
            <select
              value={importFormat}
              onChange={(e) => setImportFormat(e.target.value as "csv" | "json")}
              className="aera-input"
            >
              <option value="csv">CSV (запятая или точка с запятой)</option>
              <option value="json">JSON массив объектов</option>
            </select>
          </div>
        </div>

        <textarea
          rows={5}
          value={importContent}
          onChange={(e) => {
            setImportContent(e.target.value);
            setImportPreview(null);
          }}
          placeholder="Вставьте CSV или JSON текст, либо выберите файл выше..."
          className="aera-input font-mono text-[12px]"
        />

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => runImport(true)}
            disabled={busy || !importContent.trim()}
            className="aera-btn-outline px-4 py-2 text-[13px] cursor-pointer"
          >
            Предпросмотр (проверить)
          </button>
          <button
            type="button"
            onClick={() => runImport(false)}
            disabled={busy || !importContent.trim() || !dbConfigured}
            className="aera-btn-primary px-4 py-2 text-[13px] cursor-pointer"
          >
            Импортировать в БД
          </button>
        </div>

        {importPreview && (
          <div className="aera-surface p-3 space-y-2 text-[12px]">
            <div>
              Всего строк: <strong>{importPreview.totalRows}</strong> • Валидных:{" "}
              <strong className="text-[#17603A]">{importPreview.validRows}</strong> • Ошибок:{" "}
              <strong className={importPreview.errors.length ? "text-[#A70E1C]" : ""}>
                {importPreview.errors.length}
              </strong>
            </div>
            {importPreview.errors.length > 0 && (
              <div className="text-[#A70E1C]">
                {importPreview.errors.slice(0, 5).map((er) => (
                  <div key={er.row}>
                    Строка {er.row}: {er.message}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Настройки + Демо-режим + Телеметрия cleanup */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form onSubmit={saveSettings} className="aera-card p-5 space-y-4">
          <h2 className="font-bold text-[16px]">Параметры расчётов и AI</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] text-[#575C59] mb-1">Курс USD → KGS (для новых синков)</label>
              <input
                type="number"
                step="0.01"
                value={usdRate}
                onChange={(e) => setUsdRate(e.target.value)}
                className="aera-input tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[12px] text-[#575C59] mb-1">Порог стоп-лосса CPL (сом)</label>
              <input
                type="number"
                value={cplStopLoss}
                onChange={(e) => setCplStopLoss(e.target.value)}
                className="aera-input tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-[12px] text-[#575C59] mb-1">Модель AI по умолчанию (Gemini / OpenRouter Free)</label>
            <select value={aiModel} onChange={(e) => setAiModel(e.target.value)} className="aera-input">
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
          </div>

          <label className="flex items-center gap-2 text-[13px] cursor-pointer">
            <input
              type="checkbox"
              checked={telegramDigest}
              onChange={(e) => setTelegramDigest(e.target.checked)}
            />
            <span>Воскресный автоматический AI-дайджест в Telegram (20:00 Бишкек)</span>
          </label>

          <button type="submit" disabled={busy || !dbConfigured} className="aera-btn-primary px-4 py-2 text-[13px] cursor-pointer">
            Сохранить настройки
          </button>
        </form>

        <div className="aera-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-[16px]">
              <Database className="h-4 w-4 text-[#17603A]" />
              <span>Демо-данные и хранение телеметрии</span>
            </div>
            <span className="text-[12px] text-[#575C59] tabular-nums">web_events: {webEventsCount}</span>
          </div>

          <p className="text-[13px] text-[#575C59]">
            Ежедневный крон автоматически очищает сырые события <code className="text-[#111312]">web_events</code> старше
            90 дней. Демо-данные полностью изолированы флагом <code className="text-[#111312]">is_demo</code>.
          </p>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={seedDemo}
              disabled={busy || !dbConfigured}
              className="aera-btn-primary px-3.5 py-2 text-[13px] cursor-pointer"
            >
              Загрузить демо (30д)
            </button>
            <button
              type="button"
              onClick={clearDemo}
              disabled={busy || !dbConfigured}
              className="aera-btn-outline px-3.5 py-2 text-[13px] inline-flex items-center gap-1.5 text-[#A70E1C] cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Очистить демо</span>
            </button>
            <button
              type="button"
              onClick={() => handleSync("cleanup")}
              disabled={busy || !dbConfigured}
              className="aera-btn-outline px-3.5 py-2 text-[13px] cursor-pointer"
            >
              Очистить web_events &gt;90д
            </button>
          </div>
        </div>
      </div>

      {/* Доступ для скриптов (Export API и SQL Views) */}
      <div className="aera-card p-5 space-y-3">
        <h2 className="text-[16px] font-bold">Анализ скриптами: REST Export API и SQL Views</h2>
        <p className="text-[13px] text-[#575C59]">
          Для выгрузки любых данных в Python / Node.js используйте <code className="text-[#111312]">GET /api/export</code>{" "}
          с заголовком <code className="text-[#111312]">Authorization: Bearer &lt;ADMIN_API_KEY&gt;</code> (по умолчанию{" "}
          <code className="text-[#111312]">demo=false</code>, для CSV добавляется UTF-8 BOM) или подключайтесь напрямую к{" "}
          <code className="text-[#111312]">DATABASE_URL</code> (Views:{" "}
          <code className="text-[#111312]">v_daily_funnel</code>, <code className="text-[#111312]">v_channel_romi</code>,{" "}
          <code className="text-[#111312]">v_unit_economics</code>, <code className="text-[#111312]">v_meta_campaigns</code>,{" "}
          <code className="text-[#111312]">v_seo_opportunities</code>).
        </p>
        <div className="aera-surface p-3 font-mono text-[12px] overflow-x-auto space-y-1">
          <div>curl -H &quot;Authorization: Bearer $ADMIN_API_KEY&quot; &quot;https://YOUR_ADMIN_URL/api/export?dataset=daily_funnel&amp;format=csv&amp;from={from}&amp;to={to}&quot; -o funnel.csv</div>
          <div>node analytics/fetch_snapshot.mjs --from {from} --to {to} --format csv</div>
          <div>python analytics/analyze_romi.py --from {from} --to {to}</div>
        </div>
      </div>

      {/* Журнал синхронизаций */}
      <div className="aera-card p-4 overflow-x-auto space-y-3">
        <h2 className="text-[16px] font-bold">Журнал синхронизаций (sync_runs)</h2>
        <table className="w-full text-left text-[13px] border-collapse">
          <thead>
            <tr className="border-b border-[#E1E4E2] text-[#575C59]">
              <th className="py-2 pr-3 font-medium">Время</th>
              <th className="py-2 px-2 font-medium">Платформа</th>
              <th className="py-2 px-2 font-medium">Тип</th>
              <th className="py-2 px-2 font-medium">Статус</th>
              <th className="py-2 px-2 font-medium text-right">Строк</th>
              <th className="py-2 pl-2 font-medium">Детали</th>
            </tr>
          </thead>
          <tbody>
            {recentRuns.length > 0 ? (
              recentRuns.map((r) => (
                <tr key={r.id} className="border-b border-[#E1E4E2]/60 last:border-0">
                  <td className="py-2 pr-3 tabular-nums text-[#575C59]">
                    {new Date(r.startedAt).toLocaleString("ru-RU")}
                  </td>
                  <td className="py-2 px-2 font-medium">{r.platform}</td>
                  <td className="py-2 px-2">{r.triggerType}</td>
                  <td className="py-2 px-2">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        r.status === "ok"
                          ? "bg-[#EEF5F0] text-[#17603A]"
                          : r.status === "error"
                            ? "bg-[#FDF2F3] text-[#A70E1C]"
                            : "bg-[#F3F4F3] text-[#575C59]"
                      }`}
                    >
                      {r.status}
                    </span>
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums">{r.rowsUpserted}</td>
                  <td className="py-2 pl-2 text-[#A70E1C] text-[12px]">{r.errorMessage || "—"}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={6} className="py-6 text-center text-[#575C59]">
                  Запусков синхронизации ещё не было
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
