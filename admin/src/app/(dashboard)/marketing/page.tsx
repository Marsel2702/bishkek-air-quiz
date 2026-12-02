"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, CheckCircle2, RefreshCw, Trash2 } from "lucide-react";
import { useDateRange } from "@/components/DateRangeContext";

interface MarketingResponse {
  ok: boolean;
  dbConfigured: boolean;
  stopLossThreshold: number;
  meta: {
    kpis: {
      spendUsd: number;
      spendKgs: number;
      impressions: number;
      clicks: number;
      ctrPct: number;
      cpcUsd: number;
      leads: number;
      cplKgs: number | null;
    };
    dailySeries: Array<{
      date: string;
      spendKgs: number;
      spendUsd: number;
      leads: number;
      clicks: number;
    }>;
    campaigns: Array<{
      campaignId: string;
      campaignName: string;
      adName: string;
      spendUsd: number;
      spendKgs: number;
      impressions: number;
      clicks: number;
      ctrPct: number;
      cpcUsd: number;
      totalLeads: number;
      cplKgs: number | null;
      stopLoss: boolean;
    }>;
  } | null;
  ga4: {
    kpis: {
      sessions: number;
      users: number;
      engagedSessions: number;
      engagementRatePct: number;
      avgSessionSec: number;
      pageviews: number;
    };
    eventsFunnel: {
      sessions: number;
      viewItem: number;
      addToCart: number;
      quizComplete: number;
      generateLead: number;
      whatsappClick: number;
      phoneClick: number;
    };
    sources: Array<{
      sourceMedium: string;
      campaign: string;
      sessions: number;
      users: number;
      viewItem: number;
      addToCart: number;
      generateLead: number;
      whatsappClick: number;
    }>;
  } | null;
  otherSpend: Array<{
    id: number;
    metricDate: string;
    platform: string;
    campaignName: string;
    spendKgs: string;
    impressions: number;
    clicks: number;
    leadsCount: number;
  }>;
}

function fmt(n: number | string | null | undefined): string {
  if (n === null || n === undefined) return "—";
  const val = Math.round(Number(n) || 0);
  return val.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

function getTodayBishkek(): string {
  const d = new Date(Date.now() + 6 * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export default function MarketingPage() {
  const { from, to, isDemo } = useDateRange();
  const [tab, setTab] = useState<"meta" | "ga4" | "other">("meta");
  const [data, setData] = useState<MarketingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Форма ручных расходов прочих каналов
  const [spendDate, setSpendDate] = useState(getTodayBishkek);
  const [spendPlatform, setSpendPlatform] = useState<"lalafo" | "bloggers" | "instagram_organic" | "other">("lalafo");
  const [spendName, setSpendName] = useState("");
  const [spendKgs, setSpendKgs] = useState("450");
  const [spendClicks, setSpendClicks] = useState("0");
  const [spendLeads, setSpendLeads] = useState("0");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/marketing?from=${from}&to=${to}&demo=${isDemo}`);
      setData(await res.json());
    } finally {
      setLoading(false);
    }
  }, [from, to, isDemo]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function syncPlatform(platform: "meta_ads" | "ga4") {
    setSyncing(true);
    setNotice(null);
    try {
      const res = await fetch("/api/sync/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform, from, to }),
      });
      const json = await res.json();
      const r = json.results?.[0];
      if (r) {
        setNotice(r.message || r.error || `Статус: ${r.status}`);
      }
      await loadData();
    } finally {
      setSyncing(false);
    }
  }

  async function addOtherSpend(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    const res = await fetch("/api/ad-spend", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        metricDate: spendDate,
        platform: spendPlatform,
        campaignName: spendName.trim() || "Размещение",
        spendKgs: Number(spendKgs) || 0,
        clicks: Number(spendClicks) || 0,
        leadsCount: Number(spendLeads) || 0,
        isDemo,
      }),
    });
    if (res.ok) {
      setSpendName("");
      setNotice("Расход сохранён");
      await loadData();
    }
  }

  async function deleteOtherSpend(id: number) {
    const res = await fetch(`/api/ad-spend?id=${id}`, { method: "DELETE" });
    if (res.ok) await loadData();
  }

  const meta = data?.meta;
  const ga4 = data?.ga4;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight">Реклама и Трафик</h1>
          <p className="text-[14px] text-[#575C59]">
            Meta Ads (FB/IG), воронка событий Google Analytics 4 и расходы Lalafo / блогеров
          </p>
        </div>

        <div className="inline-flex rounded-[10px] border border-[#E1E4E2] bg-[#F3F4F3] p-0.5">
          {[
            { id: "meta", label: "Meta Ads" },
            { id: "ga4", label: "Google Analytics 4" },
            { id: "other", label: `Прочие каналы (${data?.otherSpend.length ?? 0})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as "meta" | "ga4" | "other")}
              className={`px-3 py-1.5 text-[13px] font-semibold rounded-[8px] cursor-pointer ${
                tab === t.id ? "bg-white text-[#111312] border border-[#E1E4E2]" : "text-[#575C59]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="rounded-[10px] border border-[#17603A]/30 bg-[#EEF5F0] px-4 py-2.5 text-[13px] text-[#17603A] flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {tab === "meta" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => syncPlatform("meta_ads")}
              disabled={syncing || isDemo}
              className="aera-btn-outline px-3.5 py-2 text-[13px] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              <span>Синхронизировать Meta Ads</span>
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="aera-card p-4">
              <div className="text-[12px] text-[#575C59]">Расход</div>
              <div className="text-[22px] font-bold tabular-nums">{loading ? "..." : `${fmt(meta?.kpis.spendKgs)} сом`}</div>
              <div className="text-[12px] text-[#575C59] tabular-nums">${meta ? meta.kpis.spendUsd.toFixed(2) : "0.00"}</div>
            </div>
            <div className="aera-card p-4">
              <div className="text-[12px] text-[#575C59]">Показы / Клики</div>
              <div className="text-[22px] font-bold tabular-nums">
                {fmt(meta?.kpis.impressions)} / {fmt(meta?.kpis.clicks)}
              </div>
              <div className="text-[12px] text-[#575C59] tabular-nums">CTR: {meta?.kpis.ctrPct ?? 0}%</div>
            </div>
            <div className="aera-card p-4">
              <div className="text-[12px] text-[#575C59]">CPC</div>
              <div className="text-[22px] font-bold tabular-nums">${meta ? meta.kpis.cpcUsd.toFixed(3) : "0.000"}</div>
              <div className="text-[12px] text-[#575C59]">Цена за клик</div>
            </div>
            <div className="aera-card p-4">
              <div className="text-[12px] text-[#575C59]">Лиды + Переписки</div>
              <div className="text-[22px] font-bold tabular-nums">{meta?.kpis.leads ?? 0}</div>
              <div className="text-[12px] text-[#575C59]">Из Meta Insights</div>
            </div>
            <div className="aera-card p-4">
              <div className="text-[12px] text-[#575C59]">Средний CPL</div>
              <div
                className={`text-[22px] font-bold tabular-nums ${
                  meta?.kpis.cplKgs && meta.kpis.cplKgs > (data?.stopLossThreshold ?? 160)
                    ? "text-[#A70E1C]"
                    : "text-[#17603A]"
                }`}
              >
                {meta?.kpis.cplKgs !== null && meta?.kpis.cplKgs !== undefined ? `${fmt(meta.kpis.cplKgs)} сом` : "—"}
              </div>
              <div className="text-[12px] text-[#575C59] tabular-nums">Порог: {data?.stopLossThreshold ?? 160} сом</div>
            </div>
          </div>

          <div className="aera-card p-4 space-y-3">
            <h2 className="text-[16px] font-bold">Расход (сом) и лиды Meta Ads по дням</h2>
            <div className="h-[240px]">
              {meta && meta.dailySeries.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={meta.dailySeries}>
                    <CartesianGrid stroke="#E1E4E2" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#575C59" }} tickFormatter={(v) => String(v).slice(5)} />
                    <YAxis tick={{ fontSize: 11, fill: "#575C59" }} width={48} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#FFFFFF", border: "1px solid #E1E4E2", borderRadius: 10, fontSize: 12 }}
                    />
                    <Bar dataKey="spendKgs" name="Расход (сом)" fill="#17603A" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="leads" name="Лиды" fill="#111312" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-[13px] text-[#575C59]">
                  Нет данных Meta Ads за период
                </div>
              )}
            </div>
          </div>

          <div className="aera-card p-4 overflow-x-auto space-y-3">
            <h2 className="text-[16px] font-bold">Кампании и объявления</h2>
            <table className="w-full text-left text-[13px] border-collapse">
              <thead>
                <tr className="border-b border-[#E1E4E2] text-[#575C59]">
                  <th className="py-2 pr-3 font-medium">Кампания / Креатив</th>
                  <th className="py-2 px-2 font-medium text-right">Расход</th>
                  <th className="py-2 px-2 font-medium text-right">Клики</th>
                  <th className="py-2 px-2 font-medium text-right">CTR</th>
                  <th className="py-2 px-2 font-medium text-right">Лиды</th>
                  <th className="py-2 px-2 font-medium text-right">CPL</th>
                  <th className="py-2 pl-2 text-right font-medium">Статус</th>
                </tr>
              </thead>
              <tbody>
                {meta?.campaigns && meta.campaigns.length > 0 ? (
                  meta.campaigns.map((c, idx) => (
                    <tr key={`${c.campaignId}-${idx}`} className="border-b border-[#E1E4E2]/60 last:border-0">
                      <td className="py-2 pr-3">
                        <div className="font-medium">{c.campaignName}</div>
                        <div className="text-[12px] text-[#575C59]">{c.adName}</div>
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums">
                        <div>{fmt(c.spendKgs)} сом</div>
                        <div className="text-[11px] text-[#575C59]">${c.spendUsd.toFixed(2)}</div>
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums">{c.clicks}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{c.ctrPct}%</td>
                      <td className="py-2 px-2 text-right tabular-nums font-medium">{c.totalLeads}</td>
                      <td className="py-2 px-2 text-right tabular-nums font-semibold">
                        {c.cplKgs !== null ? `${fmt(c.cplKgs)} сом` : "—"}
                      </td>
                      <td className="py-2 pl-2 text-right">
                        {c.stopLoss ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#FDF2F3] text-[#A70E1C]">
                            <AlertTriangle className="h-3 w-3" />
                            Стоп-лосс
                          </span>
                        ) : (
                          <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#EEF5F0] text-[#17603A]">
                            Норма
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-[#575C59]">
                      Нет кампаний за выбранный период
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "ga4" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => syncPlatform("ga4")}
              disabled={syncing || isDemo}
              className="aera-btn-outline px-3.5 py-2 text-[13px] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              <span>Синхронизировать GA4</span>
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="aera-card p-4">
              <div className="text-[12px] text-[#575C59]">Сессии</div>
              <div className="text-[22px] font-bold tabular-nums">{fmt(ga4?.kpis.sessions)}</div>
            </div>
            <div className="aera-card p-4">
              <div className="text-[12px] text-[#575C59]">Пользователи</div>
              <div className="text-[22px] font-bold tabular-nums">{fmt(ga4?.kpis.users)}</div>
            </div>
            <div className="aera-card p-4">
              <div className="text-[12px] text-[#575C59]">Вовлечённость</div>
              <div className="text-[22px] font-bold tabular-nums">{ga4?.kpis.engagementRatePct ?? 0}%</div>
            </div>
            <div className="aera-card p-4">
              <div className="text-[12px] text-[#575C59]">Ср. длительность</div>
              <div className="text-[22px] font-bold tabular-nums">{ga4?.kpis.avgSessionSec ?? 0} сек</div>
            </div>
          </div>

          <div className="aera-card p-4 space-y-3">
            <h2 className="text-[16px] font-bold">Воронка событий витрины (app.js → GA4)</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
              {[
                { label: "Сессии", val: ga4?.eventsFunnel.sessions ?? 0 },
                { label: "view_item", val: ga4?.eventsFunnel.viewItem ?? 0 },
                { label: "add_to_cart", val: ga4?.eventsFunnel.addToCart ?? 0 },
                { label: "quiz_complete", val: ga4?.eventsFunnel.quizComplete ?? 0 },
                { label: "generate_lead", val: ga4?.eventsFunnel.generateLead ?? 0 },
                { label: "whatsapp_click", val: ga4?.eventsFunnel.whatsappClick ?? 0 },
                { label: "phone_click", val: ga4?.eventsFunnel.phoneClick ?? 0 },
              ].map((s) => (
                <div key={s.label} className="aera-surface p-3">
                  <div className="text-[11px] text-[#575C59]">{s.label}</div>
                  <div className="text-[20px] font-bold tabular-nums mt-0.5">{fmt(s.val)}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="aera-card p-4 overflow-x-auto space-y-3">
            <h2 className="text-[16px] font-bold">Источники трафика и UTM</h2>
            <table className="w-full text-left text-[13px] border-collapse">
              <thead>
                <tr className="border-b border-[#E1E4E2] text-[#575C59]">
                  <th className="py-2 pr-3 font-medium">Source / Medium</th>
                  <th className="py-2 px-2 font-medium">Кампания</th>
                  <th className="py-2 px-2 font-medium text-right">Сессии</th>
                  <th className="py-2 px-2 font-medium text-right">Карточки</th>
                  <th className="py-2 px-2 font-medium text-right">Корзина</th>
                  <th className="py-2 px-2 font-medium text-right">Заявки</th>
                  <th className="py-2 pl-2 font-medium text-right">WhatsApp</th>
                </tr>
              </thead>
              <tbody>
                {ga4?.sources && ga4.sources.length > 0 ? (
                  ga4.sources.map((s, idx) => (
                    <tr key={`${s.sourceMedium}-${idx}`} className="border-b border-[#E1E4E2]/60 last:border-0">
                      <td className="py-2 pr-3 font-medium">{s.sourceMedium}</td>
                      <td className="py-2 px-2 text-[#575C59]">{s.campaign}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{s.sessions}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{s.viewItem}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{s.addToCart}</td>
                      <td className="py-2 px-2 text-right tabular-nums font-semibold text-[#17603A]">
                        {s.generateLead}
                      </td>
                      <td className="py-2 pl-2 text-right tabular-nums">{s.whatsappClick}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-[#575C59]">
                      Нет данных GA4 за период
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "other" && (
        <div className="space-y-4">
          <form onSubmit={addOtherSpend} className="aera-card p-4 space-y-3">
            <h2 className="text-[16px] font-bold">Добавить расход по каналу (Lalafo / Блогеры / Посевы)</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
              <div>
                <label className="block text-[12px] text-[#575C59] mb-1">Дата</label>
                <input
                  type="date"
                  value={spendDate}
                  onChange={(e) => setSpendDate(e.target.value)}
                  className="aera-input tabular-nums"
                  required
                />
              </div>
              <div>
                <label className="block text-[12px] text-[#575C59] mb-1">Канал</label>
                <select
                  value={spendPlatform}
                  onChange={(e) =>
                    setSpendPlatform(e.target.value as "lalafo" | "bloggers" | "instagram_organic" | "other")
                  }
                  className="aera-input"
                >
                  <option value="lalafo">Lalafo.kg</option>
                  <option value="bloggers">Блогеры / Бартер</option>
                  <option value="instagram_organic">Instagram Посевы</option>
                  <option value="other">Прочее</option>
                </select>
              </div>
              <div className="lg:col-span-2">
                <label className="block text-[12px] text-[#575C59] mb-1">Описание / Кампания</label>
                <input
                  type="text"
                  value={spendName}
                  onChange={(e) => setSpendName(e.target.value)}
                  placeholder="Напр. Lalafo VIP поднятие"
                  className="aera-input"
                  required
                />
              </div>
              <div>
                <label className="block text-[12px] text-[#575C59] mb-1">Расход (сом)</label>
                <input
                  type="number"
                  min={0}
                  value={spendKgs}
                  onChange={(e) => setSpendKgs(e.target.value)}
                  className="aera-input tabular-nums"
                  required
                />
              </div>
              <div>
                <label className="block text-[12px] text-[#575C59] mb-1">Лиды</label>
                <input
                  type="number"
                  min={0}
                  value={spendLeads}
                  onChange={(e) => setSpendLeads(e.target.value)}
                  className="aera-input tabular-nums"
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="w-36">
                <label className="block text-[11px] text-[#575C59] mb-1">Клики (опц.)</label>
                <input
                  type="number"
                  min={0}
                  value={spendClicks}
                  onChange={(e) => setSpendClicks(e.target.value)}
                  className="aera-input tabular-nums"
                />
              </div>
              <button type="submit" disabled={!data?.dbConfigured} className="aera-btn-primary px-4 py-2 text-[13px] cursor-pointer">
                Сохранить расход
              </button>
            </div>
          </form>

          <div className="aera-card p-4 overflow-x-auto">
            <table className="w-full text-left text-[13px] border-collapse">
              <thead>
                <tr className="border-b border-[#E1E4E2] text-[#575C59]">
                  <th className="py-2 pr-3 font-medium">Дата</th>
                  <th className="py-2 px-2 font-medium">Канал</th>
                  <th className="py-2 px-2 font-medium">Описание</th>
                  <th className="py-2 px-2 font-medium text-right">Расход</th>
                  <th className="py-2 px-2 font-medium text-right">Клики / Лиды</th>
                  <th className="py-2 pl-2 text-right font-medium"></th>
                </tr>
              </thead>
              <tbody>
                {data?.otherSpend && data.otherSpend.length > 0 ? (
                  data.otherSpend.map((r) => (
                    <tr key={r.id} className="border-b border-[#E1E4E2]/60 last:border-0">
                      <td className="py-2 pr-3 tabular-nums">{r.metricDate}</td>
                      <td className="py-2 px-2 font-medium">{r.platform}</td>
                      <td className="py-2 px-2">{r.campaignName}</td>
                      <td className="py-2 px-2 text-right tabular-nums font-medium">{fmt(r.spendKgs)} сом</td>
                      <td className="py-2 px-2 text-right tabular-nums">
                        {r.clicks} / {r.leadsCount}
                      </td>
                      <td className="py-2 pl-2 text-right">
                        <button
                          type="button"
                          onClick={() => deleteOtherSpend(r.id)}
                          className="p-1.5 text-[#575C59] hover:text-[#A70E1C] cursor-pointer"
                          aria-label="Удалить"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-[#575C59]">
                      Прочих рекламных расходов за период нет
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
