"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CheckCircle2, RefreshCw } from "lucide-react";
import { useDateRange } from "@/components/DateRangeContext";

interface SeoTechResponse {
  ok: boolean;
  dbConfigured: boolean;
  gsc: {
    kpis: {
      clicks: number;
      impressions: number;
      ctrPct: number;
      avgPosition: number;
    };
    dailySeries: Array<{ date: string; clicks: number; impressions: number }>;
    queries: Array<{
      query: string;
      page: string;
      clicks: number;
      impressions: number;
      ctrPct: number;
      avgPosition: number;
    }>;
    opportunities: Array<{
      query: string;
      page: string;
      clicks: number;
      impressions: number;
      ctrPct: number;
      avgPosition: number;
    }>;
  } | null;
  vercel: {
    deployments: Array<{
      id: number;
      snapshotDate: string;
      deploymentId: string;
      state: string;
      url: string | null;
      commitSha: string | null;
      commitMessage: string | null;
      buildDurationMs: number | null;
      errorCount: number;
    }>;
  };
  telemetry: {
    dailySeries: Array<{ date: string; pageviews: number; whatsappClicks: number }>;
    topPages: Array<{ path: string; views: number }>;
    referrers: Array<{ referrer: string; views: number }>;
    devices: Array<{ device: string; views: number }>;
    vitals: {
      avgLcpMs: number | null;
      avgCls: number | null;
      avgInpMs: number | null;
      samples: number;
    };
  } | null;
}

function fmt(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

function VitalBadge({ good }: { good: boolean | null }) {
  if (good === null) return null;
  return (
    <span
      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
        good ? "bg-[#EEF5F0] text-[#17603A]" : "bg-[#FDF2F3] text-[#A70E1C]"
      }`}
    >
      {good ? "Хорошо" : "Нужно ускорить"}
    </span>
  );
}

export default function SeoTechPage() {
  const { from, to, isDemo } = useDateRange();
  const [tab, setTab] = useState<"gsc" | "vercel">("gsc");
  const [queryMode, setQueryMode] = useState<"all" | "opportunities">("all");
  const [data, setData] = useState<SeoTechResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/seo-tech?from=${from}&to=${to}&demo=${isDemo}`);
      setData(await res.json());
    } finally {
      setLoading(false);
    }
  }, [from, to, isDemo]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function syncPlatform(platform: "gsc" | "vercel") {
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
      if (r) setNotice(r.message || r.error || `Статус: ${r.status}`);
      await loadData();
    } finally {
      setSyncing(false);
    }
  }

  const gsc = data?.gsc;
  const tel = data?.telemetry;
  const displayedQueries = queryMode === "opportunities" ? gsc?.opportunities || [] : gsc?.queries || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight">SEO и Сайт</h1>
          <p className="text-[14px] text-[#575C59]">
            Google Search Console, деплои Vercel, собственные визиты и Core Web Vitals витрины
          </p>
        </div>

        <div className="inline-flex rounded-[10px] border border-[#E1E4E2] bg-[#F3F4F3] p-0.5">
          {[
            { id: "gsc", label: "Search Console (SEO)" },
            { id: "vercel", label: "Vercel и Скорость сайта" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as "gsc" | "vercel")}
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

      {tab === "gsc" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => syncPlatform("gsc")}
              disabled={syncing || isDemo}
              className="aera-btn-outline px-3.5 py-2 text-[13px] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              <span>Синхронизировать Search Console</span>
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="aera-card p-4">
              <div className="text-[12px] text-[#575C59]">Клики из Google</div>
              <div className="text-[22px] font-bold tabular-nums">{loading ? "..." : fmt(gsc?.kpis.clicks)}</div>
            </div>
            <div className="aera-card p-4">
              <div className="text-[12px] text-[#575C59]">Показы в поиске</div>
              <div className="text-[22px] font-bold tabular-nums">{loading ? "..." : fmt(gsc?.kpis.impressions)}</div>
            </div>
            <div className="aera-card p-4">
              <div className="text-[12px] text-[#575C59]">Средний CTR</div>
              <div className="text-[22px] font-bold tabular-nums">{gsc?.kpis.ctrPct ?? 0}%</div>
            </div>
            <div className="aera-card p-4">
              <div className="text-[12px] text-[#575C59]">Средняя позиция</div>
              <div className="text-[22px] font-bold tabular-nums">{gsc?.kpis.avgPosition ?? "—"}</div>
            </div>
          </div>

          <div className="aera-card p-4 space-y-3">
            <h2 className="text-[16px] font-bold">Динамика кликов и показов в поиске</h2>
            <div className="h-[240px]">
              {gsc && gsc.dailySeries.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={gsc.dailySeries}>
                    <CartesianGrid stroke="#E1E4E2" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#575C59" }} tickFormatter={(v) => String(v).slice(5)} />
                    <YAxis tick={{ fontSize: 11, fill: "#575C59" }} width={48} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#FFFFFF", border: "1px solid #E1E4E2", borderRadius: 10, fontSize: 12 }}
                    />
                    <Area type="monotone" dataKey="impressions" name="Показы" stroke="#111312" fill="#F3F4F3" />
                    <Area type="monotone" dataKey="clicks" name="Клики" stroke="#17603A" fill="#EEF5F0" strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-[13px] text-[#575C59]">
                  Нет данных Search Console за период
                </div>
              )}
            </div>
          </div>

          <div className="aera-card p-4 overflow-x-auto space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[16px] font-bold">Поисковые запросы</h2>
              <div className="inline-flex rounded-[8px] border border-[#E1E4E2] bg-[#F3F4F3] p-0.5">
                <button
                  type="button"
                  onClick={() => setQueryMode("all")}
                  className={`px-2.5 py-1 text-[12px] font-semibold rounded-[6px] cursor-pointer ${
                    queryMode === "all" ? "bg-white text-[#111312]" : "text-[#575C59]"
                  }`}
                >
                  Все ({gsc?.queries.length ?? 0})
                </button>
                <button
                  type="button"
                  onClick={() => setQueryMode("opportunities")}
                  className={`px-2.5 py-1 text-[12px] font-semibold rounded-[6px] cursor-pointer ${
                    queryMode === "opportunities" ? "bg-white text-[#17603A]" : "text-[#575C59]"
                  }`}
                >
                  Быстрые SEO-победы ({gsc?.opportunities.length ?? 0})
                </button>
              </div>
            </div>

            <table className="w-full text-left text-[13px] border-collapse">
              <thead>
                <tr className="border-b border-[#E1E4E2] text-[#575C59]">
                  <th className="py-2 pr-3 font-medium">Запрос</th>
                  <th className="py-2 px-2 font-medium">Страница</th>
                  <th className="py-2 px-2 font-medium text-right">Клики</th>
                  <th className="py-2 px-2 font-medium text-right">Показы</th>
                  <th className="py-2 px-2 font-medium text-right">CTR</th>
                  <th className="py-2 pl-2 font-medium text-right">Позиция</th>
                </tr>
              </thead>
              <tbody>
                {displayedQueries.length > 0 ? (
                  displayedQueries.map((q, idx) => (
                    <tr key={`${q.query}-${idx}`} className="border-b border-[#E1E4E2]/60 last:border-0">
                      <td className="py-2 pr-3 font-medium">{q.query}</td>
                      <td className="py-2 px-2 text-[#575C59]">{q.page}</td>
                      <td className="py-2 px-2 text-right tabular-nums font-semibold text-[#17603A]">{q.clicks}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{q.impressions}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{q.ctrPct}%</td>
                      <td className="py-2 pl-2 text-right tabular-nums">{q.avgPosition}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-[#575C59]">
                      Запросов по выбранному фильтру пока нет
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "vercel" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => syncPlatform("vercel")}
              disabled={syncing || isDemo}
              className="aera-btn-outline px-3.5 py-2 text-[13px] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              <span>Синхронизировать Vercel</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="aera-card p-4 space-y-1">
              <div className="flex items-center justify-between text-[12px] text-[#575C59]">
                <span>LCP (Скорость главного экрана)</span>
                <VitalBadge good={tel?.vitals.avgLcpMs !== null && tel?.vitals.avgLcpMs !== undefined ? tel.vitals.avgLcpMs <= 2500 : null} />
              </div>
              <div className="text-[22px] font-bold tabular-nums">
                {tel?.vitals.avgLcpMs !== null && tel?.vitals.avgLcpMs !== undefined ? `${tel.vitals.avgLcpMs} мс` : "—"}
              </div>
              <div className="text-[11px] text-[#575C59]">Цель Google: ≤ 2 500 мс</div>
            </div>
            <div className="aera-card p-4 space-y-1">
              <div className="flex items-center justify-between text-[12px] text-[#575C59]">
                <span>CLS (Сдвиг вёрстки)</span>
                <VitalBadge good={tel?.vitals.avgCls !== null && tel?.vitals.avgCls !== undefined ? tel.vitals.avgCls <= 0.1 : null} />
              </div>
              <div className="text-[22px] font-bold tabular-nums">
                {tel?.vitals.avgCls !== null && tel?.vitals.avgCls !== undefined ? tel.vitals.avgCls.toFixed(3) : "—"}
              </div>
              <div className="text-[11px] text-[#575C59]">Цель Google: ≤ 0.100</div>
            </div>
            <div className="aera-card p-4 space-y-1">
              <div className="flex items-center justify-between text-[12px] text-[#575C59]">
                <span>INP (Отклик интерфейса)</span>
                <VitalBadge good={tel?.vitals.avgInpMs !== null && tel?.vitals.avgInpMs !== undefined ? tel.vitals.avgInpMs <= 200 : null} />
              </div>
              <div className="text-[22px] font-bold tabular-nums">
                {tel?.vitals.avgInpMs !== null && tel?.vitals.avgInpMs !== undefined ? `${tel.vitals.avgInpMs} мс` : "—"}
              </div>
              <div className="text-[11px] text-[#575C59]">Замеров: {tel?.vitals.samples ?? 0}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="aera-card p-4 lg:col-span-2 space-y-3">
              <h2 className="text-[16px] font-bold">Просмотры сайта (/api/collect) и клики WhatsApp</h2>
              <div className="h-[220px]">
                {tel && tel.dailySeries.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={tel.dailySeries}>
                      <CartesianGrid stroke="#E1E4E2" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#575C59" }} tickFormatter={(v) => String(v).slice(5)} />
                      <YAxis tick={{ fontSize: 11, fill: "#575C59" }} width={40} />
                      <Tooltip
                        contentStyle={{ backgroundColor: "#FFFFFF", border: "1px solid #E1E4E2", borderRadius: 10, fontSize: 12 }}
                      />
                      <Area type="monotone" dataKey="pageviews" name="Просмотры" stroke="#17603A" fill="#EEF5F0" strokeWidth={2} />
                      <Area type="monotone" dataKey="whatsappClicks" name="Клики WA" stroke="#111312" fill="transparent" />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-[13px] text-[#575C59]">
                    Пока нет событий /api/collect за период
                  </div>
                )}
              </div>
            </div>

            <div className="aera-card p-4 space-y-4">
              <div>
                <h3 className="text-[14px] font-bold mb-2">Топ страниц</h3>
                <div className="space-y-1.5 text-[13px]">
                  {tel?.topPages.length ? (
                    tel.topPages.map((p) => (
                      <div key={p.path} className="flex justify-between">
                        <span className="truncate pr-2">{p.path}</span>
                        <span className="font-semibold tabular-nums">{p.views}</span>
                      </div>
                    ))
                  ) : (
                    <div className="text-[#575C59]">—</div>
                  )}
                </div>
              </div>
              <div className="pt-3 border-t border-[#E1E4E2]">
                <h3 className="text-[14px] font-bold mb-2">Источники переходов</h3>
                <div className="space-y-1.5 text-[13px]">
                  {tel?.referrers.length ? (
                    tel.referrers.map((r) => (
                      <div key={r.referrer} className="flex justify-between">
                        <span className="truncate pr-2 text-[#575C59]">{r.referrer}</span>
                        <span className="font-semibold tabular-nums">{r.views}</span>
                      </div>
                    ))
                  ) : (
                    <div className="text-[#575C59]">—</div>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="aera-card p-4 overflow-x-auto space-y-3">
            <h2 className="text-[16px] font-bold">Последние деплои Vercel (витрина)</h2>
            <table className="w-full text-left text-[13px] border-collapse">
              <thead>
                <tr className="border-b border-[#E1E4E2] text-[#575C59]">
                  <th className="py-2 pr-3 font-medium">Дата</th>
                  <th className="py-2 px-2 font-medium">Статус</th>
                  <th className="py-2 px-2 font-medium">Коммит</th>
                  <th className="py-2 px-2 font-medium">URL</th>
                  <th className="py-2 pl-2 text-right font-medium">Сборка</th>
                </tr>
              </thead>
              <tbody>
                {data?.vercel.deployments.length ? (
                  data.vercel.deployments.map((d) => (
                    <tr key={d.deploymentId} className="border-b border-[#E1E4E2]/60 last:border-0">
                      <td className="py-2 pr-3 tabular-nums">{d.snapshotDate}</td>
                      <td className="py-2 px-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            d.state === "READY"
                              ? "bg-[#EEF5F0] text-[#17603A]"
                              : "bg-[#FDF2F3] text-[#A70E1C]"
                          }`}
                        >
                          {d.state}
                        </span>
                      </td>
                      <td className="py-2 px-2">
                        <span className="font-mono text-[12px] text-[#575C59] mr-1.5">{d.commitSha || "—"}</span>
                        <span>{d.commitMessage || "—"}</span>
                      </td>
                      <td className="py-2 px-2 text-[#575C59]">{d.url || "—"}</td>
                      <td className="py-2 pl-2 text-right tabular-nums">
                        {d.buildDurationMs ? `${Math.round(d.buildDurationMs / 1000)} сек` : "—"}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-[#575C59]">
                      Деплои ещё не синхронизированы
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
