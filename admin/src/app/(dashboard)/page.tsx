"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowRight, Database, Sparkles } from "lucide-react";
import { useDateRange } from "@/components/DateRangeContext";

interface OverviewResponse {
  ok: boolean;
  dbConfigured: boolean;
  isDemo: boolean;
  hasData: boolean;
  kpis: {
    revenueKgs: number;
    revenueDeltaPct: number | null;
    netProfitAfterAdsKgs: number;
    netProfitDeltaPct: number | null;
    marginPct: number;
    orders: number;
    ordersDeltaPct: number | null;
    unitsSold: number;
    avgOrderValueKgs: number;
    leads: number;
    leadsDeltaPct: number | null;
    adSpendKgs: number;
    adSpendUsd: number;
    adSpendDeltaPct: number | null;
    romiPct: number | null;
    roas: number | null;
    cacKgs: number | null;
    visits: number;
    avgAqi: number | null;
  } | null;
  dailySeries: Array<{
    date: string;
    revenueKgs: number;
    adSpendKgs: number;
    netProfitKgs: number;
    orders: number;
    leads: number;
    aqi: number | null;
  }>;
  funnel: {
    impressions: number;
    clicks: number;
    visits: number;
    leads: number;
    orders: number;
  } | null;
  channels: Array<{
    channel: string;
    label: string;
    orders: number;
    units: number;
    leads: number;
    revenueKgs: number;
    adSpendKgs: number;
    netProfitKgs: number;
    cacKgs: number | null;
    roas: number | null;
    romiPct: number | null;
  }>;
  topSkus: Array<{
    sku: string;
    productName: string;
    units: number;
    revenueKgs: number;
    profitKgs: number;
    marginPct: number;
  }>;
  latestAiReport: {
    id: number;
    title: string;
    markdownBody: string;
    createdAt: string;
  } | null;
}

function fmtNum(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

function DeltaBadge({ val }: { val: number | null | undefined }) {
  if (val === null || val === undefined) return null;
  const positive = val >= 0;
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
        positive ? "bg-[#EEF5F0] text-[#17603A]" : "bg-[#FDF2F3] text-[#A70E1C]"
      }`}
    >
      {positive ? "+" : ""}
      {val}%
    </span>
  );
}

export default function OverviewPage() {
  const { from, to, isDemo, setIsDemo } = useDateRange();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/overview?from=${from}&to=${to}&demo=${isDemo}`);
      const json = (await res.json()) as OverviewResponse;
      setData(json);
    } finally {
      setLoading(false);
    }
  }, [from, to, isDemo]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleSeedDemo() {
    setSeeding(true);
    try {
      const res = await fetch("/api/demo", { method: "POST" });
      if (res.ok) {
        setIsDemo(true);
      }
    } finally {
      setSeeding(false);
    }
  }

  const kpis = data?.kpis;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight">Обзор бизнеса</h1>
          <p className="text-[14px] text-[#575C59]">
            Сводка выручки, рекламы, воронки сайта и смога в Бишкеке ({from} — {to})
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/sales" className="aera-btn-primary px-3.5 py-2 text-[13px] inline-flex items-center gap-1.5">
            <span>+ Записать продажу</span>
          </Link>
        </div>
      </div>

      {data && !data.dbConfigured && (
        <div className="aera-surface p-5 space-y-2">
          <div className="flex items-center gap-2 font-semibold text-[#111312]">
            <Database className="h-4 w-4 text-[#17603A]" />
            <span>База данных Neon PostgreSQL не подключена</span>
          </div>
          <p className="text-[14px] text-[#575C59]">
            Задайте <code className="text-[#111312] font-semibold">DATABASE_URL</code> в{" "}
            <code className="text-[#111312] font-semibold">admin/.env.local</code> и выполните{" "}
            <code className="text-[#111312] font-semibold">npm run admin:db:init</code>, после чего можно загрузить 30 дней
            демо-данных или сразу принимать боевые заявки с сайта.
          </p>
        </div>
      )}

      {data?.dbConfigured && !data.hasData && !loading && (
        <div className="aera-card p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-[17px] font-bold">
              {isDemo ? "Демо-данные ещё не загружены" : "В боевом режиме пока нет записей за выбранный период"}
            </h2>
            <p className="text-[14px] text-[#575C59]">
              Загрузите 30 дней тестовых данных (продажи, Meta Ads, GA4, Search Console и AQI) или добавьте первую реальную
              продажу во вкладке «Продажи и Лиды».
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSeedDemo}
              disabled={seeding}
              className="aera-btn-primary px-4 py-2.5 text-[13px] cursor-pointer"
            >
              {seeding ? "Загрузка..." : "Загрузить демо-данные (30д)"}
            </button>
            <Link href="/sales" className="aera-btn-outline px-4 py-2.5 text-[13px]">
              Ввести продажу
            </Link>
          </div>
        </div>
      )}

      {/* 6 KPI карточек */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        <div className="aera-card p-4 space-y-1.5">
          <div className="flex items-center justify-between text-[13px] text-[#575C59]">
            <span>Выручка</span>
            <DeltaBadge val={kpis?.revenueDeltaPct} />
          </div>
          <div className="text-[26px] font-bold tabular-nums tracking-tight">
            {loading ? "..." : `${fmtNum(kpis?.revenueKgs)} сом`}
          </div>
          <div className="text-[12px] text-[#575C59] tabular-nums">
            Ср. чек: {fmtNum(kpis?.avgOrderValueKgs)} сом • {kpis?.unitsSold ?? 0} шт.
          </div>
        </div>

        <div className="aera-card p-4 space-y-1.5">
          <div className="flex items-center justify-between text-[13px] text-[#575C59]">
            <span>Чистая прибыль (после рекламы)</span>
            <DeltaBadge val={kpis?.netProfitDeltaPct} />
          </div>
          <div
            className={`text-[26px] font-bold tabular-nums tracking-tight ${
              (kpis?.netProfitAfterAdsKgs ?? 0) < 0 ? "text-[#A70E1C]" : "text-[#17603A]"
            }`}
          >
            {loading ? "..." : `${fmtNum(kpis?.netProfitAfterAdsKgs)} сом`}
          </div>
          <div className="text-[12px] text-[#575C59] tabular-nums">
            Валовая маржа SKU: {kpis ? `${kpis.marginPct}%` : "—"}
          </div>
        </div>

        <div className="aera-card p-4 space-y-1.5">
          <div className="flex items-center justify-between text-[13px] text-[#575C59]">
            <span>Заказы / Лиды</span>
            <DeltaBadge val={kpis?.ordersDeltaPct} />
          </div>
          <div className="text-[26px] font-bold tabular-nums tracking-tight">
            {loading ? "..." : `${kpis?.orders ?? 0} / ${kpis?.leads ?? 0}`}
          </div>
          <div className="text-[12px] text-[#575C59] tabular-nums">
            Конверсия лида:{" "}
            {kpis && kpis.leads > 0 ? `${Math.round((kpis.orders / kpis.leads) * 1000) / 10}%` : "—"}
          </div>
        </div>

        <div className="aera-card p-4 space-y-1.5">
          <div className="flex items-center justify-between text-[13px] text-[#575C59]">
            <span>Расход рекламы</span>
            <DeltaBadge val={kpis?.adSpendDeltaPct} />
          </div>
          <div className="text-[26px] font-bold tabular-nums tracking-tight">
            {loading ? "..." : `${fmtNum(kpis?.adSpendKgs)} сом`}
          </div>
          <div className="text-[12px] text-[#575C59] tabular-nums">
            ${kpis ? kpis.adSpendUsd.toFixed(2) : "0.00"} • CAC:{" "}
            {kpis?.cacKgs !== null && kpis?.cacKgs !== undefined ? `${fmtNum(kpis.cacKgs)} сом` : "—"}
          </div>
        </div>

        <div className="aera-card p-4 space-y-1.5">
          <div className="flex items-center justify-between text-[13px] text-[#575C59]">
            <span>ROMI / ROAS</span>
          </div>
          <div className="text-[26px] font-bold tabular-nums tracking-tight">
            {loading
              ? "..."
              : `${kpis?.romiPct !== null && kpis?.romiPct !== undefined ? `${kpis.romiPct}%` : "—"} / ${
                  kpis?.roas !== null && kpis?.roas !== undefined ? `${kpis.roas}x` : "—"
                }`}
          </div>
          <div className="text-[12px] text-[#575C59]">Окупаемость на валовой прибыли SKU</div>
        </div>

        <div className="aera-card p-4 space-y-1.5">
          <div className="flex items-center justify-between text-[13px] text-[#575C59]">
            <span>Визиты и AQI Бишкека</span>
          </div>
          <div className="text-[26px] font-bold tabular-nums tracking-tight">
            {loading ? "..." : fmtNum(kpis?.visits)}
          </div>
          <div className="text-[12px] text-[#575C59] tabular-nums">
            Средний AQI за период: {kpis?.avgAqi !== null && kpis?.avgAqi !== undefined ? kpis.avgAqi : "—"}
          </div>
        </div>
      </div>

      {/* График + Воронка */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="aera-card p-4 lg:col-span-2 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-bold">Динамика: выручка, прибыль и реклама</h2>
            <span className="text-[12px] text-[#575C59]">сом / день</span>
          </div>
          <div className="h-[280px] w-full">
            {data && data.dailySeries.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.dailySeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#E1E4E2" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#575C59" }} tickFormatter={(v) => String(v).slice(5)} />
                  <YAxis tick={{ fontSize: 11, fill: "#575C59" }} width={54} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#FFFFFF",
                      border: "1px solid #E1E4E2",
                      borderRadius: 10,
                      fontSize: 12,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenueKgs"
                    name="Выручка"
                    stroke="#17603A"
                    fill="#EEF5F0"
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="netProfitKgs"
                    name="Чистая прибыль"
                    stroke="#111312"
                    fill="transparent"
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="adSpendKgs"
                    name="Реклама"
                    stroke="#A70E1C"
                    fill="transparent"
                    strokeWidth={1.5}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-[13px] text-[#575C59]">
                Нет данных для графика за выбранный период
              </div>
            )}
          </div>
        </div>

        <div className="aera-card p-4 space-y-3">
          <h2 className="text-[16px] font-bold">Сквозная воронка</h2>
          {data?.funnel ? (
            <div className="space-y-2.5">
              {[
                { label: "Показы (Meta + Поиск)", value: data.funnel.impressions },
                { label: "Клики", value: data.funnel.clicks },
                { label: "Визиты сайта", value: data.funnel.visits },
                { label: "Лиды (/api/order)", value: data.funnel.leads },
                { label: "Продажи (заказы)", value: data.funnel.orders },
              ].map((step, i, arr) => {
                const maxVal = Math.max(1, arr[0].value || arr[2].value || 1);
                const widthPct = Math.max(6, Math.min(100, Math.round((step.value / maxVal) * 100)));
                return (
                  <div key={step.label} className="space-y-1">
                    <div className="flex items-center justify-between text-[13px]">
                      <span className="text-[#575C59]">{step.label}</span>
                      <span className="font-semibold tabular-nums">{fmtNum(step.value)}</span>
                    </div>
                    <div className="h-2 rounded-full bg-[#F3F4F3] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${widthPct}%`,
                          backgroundColor: i === arr.length - 1 ? "#17603A" : "#111312",
                          opacity: 0.25 + i * 0.18,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-[13px] text-[#575C59]">Нет данных</div>
          )}

          {data?.latestAiReport && (
            <div className="mt-4 pt-3 border-t border-[#E1E4E2] space-y-1.5">
              <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#17603A]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Последний AI-инсайт</span>
              </div>
              <div className="text-[13px] font-medium text-[#111312]">{data.latestAiReport.title}</div>
              <Link
                href="/ai"
                className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#17603A] hover:underline"
              >
                <span>Открыть AI-Аналитика</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Каналы и Топ SKU */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="aera-card p-4 space-y-3 overflow-x-auto">
          <h2 className="text-[16px] font-bold">Эффективность каналов</h2>
          <table className="w-full text-left text-[13px] border-collapse">
            <thead>
              <tr className="border-b border-[#E1E4E2] text-[#575C59]">
                <th className="py-2 pr-3 font-medium">Канал</th>
                <th className="py-2 px-2 font-medium text-right">Заказы</th>
                <th className="py-2 px-2 font-medium text-right">Выручка</th>
                <th className="py-2 px-2 font-medium text-right">Расход</th>
                <th className="py-2 pl-2 font-medium text-right">ROMI</th>
              </tr>
            </thead>
            <tbody>
              {data?.channels && data.channels.length > 0 ? (
                data.channels.map((c) => (
                  <tr key={c.channel} className="border-b border-[#E1E4E2]/60 last:border-0">
                    <td className="py-2 pr-3 font-medium">{c.label}</td>
                    <td className="py-2 px-2 text-right tabular-nums">{c.orders}</td>
                    <td className="py-2 px-2 text-right tabular-nums">{fmtNum(c.revenueKgs)} сом</td>
                    <td className="py-2 px-2 text-right tabular-nums">{fmtNum(c.adSpendKgs)} сом</td>
                    <td
                      className={`py-2 pl-2 text-right font-semibold tabular-nums ${
                        c.romiPct !== null && c.romiPct < 0 ? "text-[#A70E1C]" : "text-[#17603A]"
                      }`}
                    >
                      {c.romiPct !== null ? `${c.romiPct}%` : "—"}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-[#575C59]">
                    Нет данных по каналам
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="aera-card p-4 space-y-3 overflow-x-auto">
          <h2 className="text-[16px] font-bold">Продажи по SKU</h2>
          <table className="w-full text-left text-[13px] border-collapse">
            <thead>
              <tr className="border-b border-[#E1E4E2] text-[#575C59]">
                <th className="py-2 pr-3 font-medium">Модель / Комплект</th>
                <th className="py-2 px-2 font-medium text-right">Шт.</th>
                <th className="py-2 px-2 font-medium text-right">Выручка</th>
                <th className="py-2 px-2 font-medium text-right">Прибыль</th>
                <th className="py-2 pl-2 font-medium text-right">Маржа</th>
              </tr>
            </thead>
            <tbody>
              {data?.topSkus && data.topSkus.length > 0 ? (
                data.topSkus.map((s) => (
                  <tr key={s.sku} className="border-b border-[#E1E4E2]/60 last:border-0">
                    <td className="py-2 pr-3">
                      <div className="font-medium">{s.productName}</div>
                      <div className="text-[11px] text-[#575C59]">{s.sku}</div>
                    </td>
                    <td className="py-2 px-2 text-right tabular-nums">{s.units}</td>
                    <td className="py-2 px-2 text-right tabular-nums">{fmtNum(s.revenueKgs)} сом</td>
                    <td className="py-2 px-2 text-right tabular-nums text-[#17603A] font-medium">
                      {fmtNum(s.profitKgs)} сом
                    </td>
                    <td className="py-2 pl-2 text-right tabular-nums font-semibold">{s.marginPct}%</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-[#575C59]">
                    Нет продаж за период
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
