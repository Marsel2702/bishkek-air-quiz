"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Plus, Trash2, CheckCircle2 } from "lucide-react";
import { useDateRange } from "@/components/DateRangeContext";

interface SkuItem {
  sku: string;
  modelId: string;
  name: string;
  packageType: string;
  listPriceKgs: string;
  cogsKgs: string;
  defaultDeliveryKgs: string;
  stockCount: number;
}

interface SaleRow {
  id: number;
  orderGroupId: string;
  saleDate: string;
  sku: string;
  productName: string;
  quantity: number;
  unitPriceKgs: string;
  discountKgs: string;
  totalRevenueKgs: string;
  unitCogsKgs: string;
  deliveryCostKgs: string;
  netProfitKgs: string;
  channel: string;
  district: string | null;
  paymentMethod: string;
  status: string;
  customerNote: string | null;
}

interface LeadRow {
  id: number;
  leadDate: string;
  sourceChannel: string;
  formSource: string;
  customerName: string | null;
  phone: string | null;
  district: string | null;
  sku: string | null;
  modelName: string | null;
  packageName: string | null;
  quotedAmountKgs: string | null;
  paymentMethod: string | null;
  utmSource: string | null;
  utmCampaign: string | null;
  status: string;
  saleGroupId: string | null;
}

interface DraftLine {
  sku: string;
  quantity: number;
  unitPriceKgs: number;
  discountKgs: number;
  unitCogsKgs: number;
}

const CHANNELS = [
  { id: "meta_ads", label: "Meta Ads (FB/IG)" },
  { id: "instagram_organic", label: "Instagram Органика" },
  { id: "whatsapp", label: "WhatsApp" },
  { id: "lalafo", label: "Lalafo.kg" },
  { id: "google_seo", label: "Google Поиск" },
  { id: "direct", label: "Прямой заход / Сайт" },
  { id: "blogger", label: "Блогеры / Бартер" },
  { id: "referral", label: "Реферал" },
  { id: "b2b", label: "B2B" },
];

const PAYMENTS = ["MBank", "Optima Pay", "Элкарт / QR", "Наличными при получении"];
const DISTRICTS = [
  "Южные мкр / Асанбай",
  "Центр / Филармония",
  "Восток-5 / Аламедин",
  "Запад / Кызыл-Аскер",
  "Нижняя зона / Жилмассивы",
];

function fmt(v: number | string | null | undefined): string {
  const n = Math.round(Number(v) || 0);
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

function getTodayBishkek(): string {
  const d = new Date(Date.now() + 6 * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export default function SalesPage() {
  const { from, to, isDemo } = useDateRange();
  const [tab, setTab] = useState<"sales" | "leads" | "sku">("sales");
  const [skus, setSkus] = useState<SkuItem[]>([]);
  const [salesList, setSalesList] = useState<SaleRow[]>([]);
  const [leadsList, setLeadsList] = useState<LeadRow[]>([]);
  const [dbConfigured, setDbConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [channelFilter, setChannelFilter] = useState("all");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Форма новой продажи
  const [saleDate, setSaleDate] = useState(getTodayBishkek);
  const [channel, setChannel] = useState("meta_ads");
  const [paymentMethod, setPaymentMethod] = useState("MBank");
  const [district, setDistrict] = useState(DISTRICTS[0]);
  const [deliveryCost, setDeliveryCost] = useState(200);
  const [customerNote, setCustomerNote] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([
    { sku: "AR-6662", quantity: 1, unitPriceKgs: 5490, discountKgs: 0, unitCogsKgs: 2850 },
  ]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [skuRes, salesRes, leadsRes] = await Promise.all([
        fetch("/api/sku"),
        fetch(`/api/sales?from=${from}&to=${to}&demo=${isDemo}&channel=${channelFilter}`),
        fetch(`/api/leads?from=${from}&to=${to}&demo=${isDemo}`),
      ]);
      const skuJson = await skuRes.json();
      const salesJson = await salesRes.json();
      const leadsJson = await leadsRes.json();

      setDbConfigured(skuJson.dbConfigured !== false);
      if (Array.isArray(skuJson.items)) {
        setSkus(skuJson.items);
      }
      if (Array.isArray(salesJson.items)) setSalesList(salesJson.items);
      if (Array.isArray(leadsJson.items)) setLeadsList(leadsJson.items);
    } finally {
      setLoading(false);
    }
  }, [from, to, isDemo, channelFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const skuMap = useMemo(() => new Map(skus.map((s) => [s.sku, s])), [skus]);

  function updateLine(idx: number, patch: Partial<DraftLine>) {
    setLines((prev) =>
      prev.map((line, i) => {
        if (i !== idx) return line;
        const next = { ...line, ...patch };
        if (patch.sku) {
          const info = skuMap.get(patch.sku);
          if (info) {
            next.unitPriceKgs = Number(info.listPriceKgs);
            next.unitCogsKgs = Number(info.cogsKgs);
            if (idx === 0) setDeliveryCost(Number(info.defaultDeliveryKgs));
          }
        }
        return next;
      }),
    );
  }

  function addLine() {
    const fallback = skuMap.get("FILTER-AR6662") || skus[0];
    setLines((prev) => [
      ...prev,
      {
        sku: fallback?.sku || "FILTER-AR6662",
        quantity: 1,
        unitPriceKgs: fallback?.sku === "FILTER-AR6662" ? 690 : Number(fallback?.listPriceKgs || 690),
        discountKgs: 0,
        unitCogsKgs: Number(fallback?.cogsKgs || 340),
      },
    ]);
  }

  const draftSummary = useMemo(() => {
    const revenue = lines.reduce(
      (sum, l) => sum + Math.max(0, l.unitPriceKgs * l.quantity - l.discountKgs),
      0,
    );
    const cogs = lines.reduce((sum, l) => sum + l.unitCogsKgs * l.quantity, 0);
    return {
      revenue,
      profit: revenue - cogs - deliveryCost,
    };
  }, [lines, deliveryCost]);

  async function handleCreateSale(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          saleDate,
          channel,
          paymentMethod,
          district,
          deliveryCostKgs: deliveryCost,
          customerNote: customerNote.trim() || null,
          isDemo,
          items: lines.map((l) => ({
            sku: l.sku,
            quantity: l.quantity,
            unitPriceKgs: l.unitPriceKgs,
            discountKgs: l.discountKgs,
            unitCogsKgs: l.unitCogsKgs,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setNotice(json.error || "Не удалось сохранить продажу");
        return;
      }
      setCustomerNote("");
      setNotice(`Заказ ${json.orderGroupId} сохранён`);
      await loadAll();
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteSale(id: number) {
    const res = await fetch(`/api/sales/${id}`, { method: "DELETE" });
    if (res.ok) {
      setSalesList((prev) => prev.filter((s) => s.id !== id));
    }
  }

  async function handleConvertLead(leadId: number) {
    setNotice(null);
    const res = await fetch(`/api/leads/${leadId}/convert`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const json = await res.json();
    if (res.ok) {
      setNotice(`Лид #${leadId} переведён в продажу (${json.sale?.orderGroupId})`);
      await loadAll();
    }
  }

  async function handleLeadStatus(leadId: number, status: string) {
    const res = await fetch(`/api/leads/${leadId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setLeadsList((prev) => prev.map((l) => (l.id === leadId ? { ...l, status } : l)));
    }
  }

  async function handleSaveSku(item: SkuItem) {
    const res = await fetch("/api/sku", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sku: item.sku,
        listPriceKgs: Number(item.listPriceKgs),
        cogsKgs: Number(item.cogsKgs),
        defaultDeliveryKgs: Number(item.defaultDeliveryKgs),
        stockCount: Number(item.stockCount),
      }),
    });
    if (res.ok) {
      setNotice(`SKU ${item.sku} обновлён`);
      await loadAll();
    }
  }

  function exportSalesCsv() {
    const headers = [
      "order_group_id",
      "sale_date",
      "sku",
      "product_name",
      "quantity",
      "unit_price_kgs",
      "discount_kgs",
      "total_revenue_kgs",
      "unit_cogs_kgs",
      "delivery_cost_kgs",
      "net_profit_kgs",
      "channel",
      "district",
      "payment_method",
      "status",
    ];
    const escapeCell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = salesList.map((s) =>
      [
        s.orderGroupId,
        s.saleDate,
        s.sku,
        s.productName,
        s.quantity,
        s.unitPriceKgs,
        s.discountKgs,
        s.totalRevenueKgs,
        s.unitCogsKgs,
        s.deliveryCostKgs,
        s.netProfitKgs,
        s.channel,
        s.district,
        s.paymentMethod,
        s.status,
      ]
        .map(escapeCell)
        .join(","),
    );
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `aera-sales-${from}-${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight">Продажи, Лиды и SKU</h1>
          <p className="text-[14px] text-[#575C59]">
            Учёт реальных заказов ({isDemo ? "демо-режим" : "боевой режим"}), заявки с сайта и себестоимость
          </p>
        </div>

        {/* Переключатель вкладок */}
        <div className="inline-flex rounded-[10px] border border-[#E1E4E2] bg-[#F3F4F3] p-0.5">
          {[
            { id: "sales", label: `Продажи (${salesList.length})` },
            { id: "leads", label: `Лиды с сайта (${leadsList.length})` },
            { id: "sku", label: "SKU и Себестоимость" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as "sales" | "leads" | "sku")}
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

      {tab === "sales" && (
        <div className="space-y-5">
          {/* Форма быстрого ввода заказа */}
          <form onSubmit={handleCreateSale} className="aera-card p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[16px] font-bold">Быстрая запись заказа</h2>
              <div className="text-[13px] tabular-nums">
                Итого: <strong className="text-[#111312]">{fmt(draftSummary.revenue)} сом</strong> • Прибыль:{" "}
                <strong className={draftSummary.profit >= 0 ? "text-[#17603A]" : "text-[#A70E1C]"}>
                  {fmt(draftSummary.profit)} сом
                </strong>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-[12px] text-[#575C59] mb-1">Дата продажи</label>
                <input
                  type="date"
                  value={saleDate}
                  onChange={(e) => setSaleDate(e.target.value)}
                  className="aera-input tabular-nums"
                  required
                />
              </div>
              <div>
                <label className="block text-[12px] text-[#575C59] mb-1">Канал</label>
                <select value={channel} onChange={(e) => setChannel(e.target.value)} className="aera-input">
                  {CHANNELS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] text-[#575C59] mb-1">Оплата</label>
                <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="aera-input">
                  {PAYMENTS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] text-[#575C59] mb-1">Район Бишкека</label>
                <select value={district} onChange={(e) => setDistrict(e.target.value)} className="aera-input">
                  {DISTRICTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] text-[#575C59] mb-1">Доставка (сом)</label>
                <input
                  type="number"
                  min={0}
                  value={deliveryCost}
                  onChange={(e) => setDeliveryCost(Number(e.target.value) || 0)}
                  className="aera-input tabular-nums"
                />
              </div>
            </div>

            {/* Позиции заказа */}
            <div className="space-y-2">
              {lines.map((line, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end bg-[#F3F4F3]/70 p-3 rounded-[10px]">
                  <div className="sm:col-span-5">
                    <label className="block text-[11px] text-[#575C59] mb-1">Товар / Комплект</label>
                    <select
                      value={line.sku}
                      onChange={(e) => updateLine(idx, { sku: e.target.value })}
                      className="aera-input"
                    >
                      {skus.map((s) => (
                        <option key={s.sku} value={s.sku}>
                          {s.name} ({fmt(s.listPriceKgs)} сом)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] text-[#575C59] mb-1">Кол-во</label>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={line.quantity}
                      onChange={(e) => updateLine(idx, { quantity: Number(e.target.value) || 1 })}
                      className="aera-input tabular-nums"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] text-[#575C59] mb-1">Цена (сом)</label>
                    <input
                      type="number"
                      min={0}
                      value={line.unitPriceKgs}
                      onChange={(e) => updateLine(idx, { unitPriceKgs: Number(e.target.value) || 0 })}
                      className="aera-input tabular-nums"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] text-[#575C59] mb-1">Скидка (сом)</label>
                    <input
                      type="number"
                      min={0}
                      value={line.discountKgs}
                      onChange={(e) => updateLine(idx, { discountKgs: Number(e.target.value) || 0 })}
                      className="aera-input tabular-nums"
                    />
                  </div>
                  <div className="sm:col-span-1 flex justify-end">
                    {lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-2.5 rounded-[10px] border border-[#E1E4E2] bg-white text-[#A70E1C] cursor-pointer"
                        aria-label="Удалить позицию"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={addLine}
                  className="aera-btn-outline px-3 py-2 text-[13px] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>Добавить позицию</span>
                </button>
                <input
                  type="text"
                  value={customerNote}
                  onChange={(e) => setCustomerNote(e.target.value)}
                  placeholder="Комментарий (промокод, имя...)"
                  className="aera-input sm:w-64"
                />
              </div>

              <button
                type="submit"
                disabled={saving || !dbConfigured}
                className="aera-btn-primary px-5 py-2.5 text-[13px] cursor-pointer"
              >
                {saving ? "Сохранение..." : "Сохранить заказ"}
              </button>
            </div>
          </form>

          {/* Журнал продаж */}
          <div className="aera-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[16px] font-bold">Журнал продаж</h2>
              <div className="flex items-center gap-2">
                <select
                  value={channelFilter}
                  onChange={(e) => setChannelFilter(e.target.value)}
                  className="border border-[#E1E4E2] rounded-[8px] px-2.5 py-1.5 text-[13px] bg-white"
                >
                  <option value="all">Все каналы</option>
                  {CHANNELS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={exportSalesCsv}
                  className="aera-btn-outline px-3 py-1.5 text-[13px] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>CSV</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px] border-collapse">
                <thead>
                  <tr className="border-b border-[#E1E4E2] text-[#575C59]">
                    <th className="py-2 pr-3 font-medium">Дата / Заказ</th>
                    <th className="py-2 px-2 font-medium">Товар</th>
                    <th className="py-2 px-2 font-medium text-right">Шт.</th>
                    <th className="py-2 px-2 font-medium text-right">Выручка</th>
                    <th className="py-2 px-2 font-medium text-right">Прибыль</th>
                    <th className="py-2 px-2 font-medium">Канал</th>
                    <th className="py-2 px-2 font-medium">Оплата</th>
                    <th className="py-2 pl-2 text-right font-medium"></th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-[#575C59]">
                        Загрузка...
                      </td>
                    </tr>
                  ) : salesList.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-[#575C59]">
                        Продаж за выбранный период нет
                      </td>
                    </tr>
                  ) : (
                    salesList.map((s) => (
                      <tr key={s.id} className="border-b border-[#E1E4E2]/60 last:border-0">
                        <td className="py-2 pr-3 tabular-nums">
                          <div className="font-medium">{s.saleDate}</div>
                          <div className="text-[11px] text-[#575C59]">{s.orderGroupId}</div>
                        </td>
                        <td className="py-2 px-2">
                          <div className="font-medium">{s.productName}</div>
                          {s.district && <div className="text-[11px] text-[#575C59]">{s.district}</div>}
                        </td>
                        <td className="py-2 px-2 text-right tabular-nums">{s.quantity}</td>
                        <td className="py-2 px-2 text-right tabular-nums font-medium">
                          {fmt(s.totalRevenueKgs)} сом
                        </td>
                        <td
                          className={`py-2 px-2 text-right tabular-nums font-semibold ${
                            Number(s.netProfitKgs) >= 0 ? "text-[#17603A]" : "text-[#A70E1C]"
                          }`}
                        >
                          {fmt(s.netProfitKgs)} сом
                        </td>
                        <td className="py-2 px-2">{s.channel}</td>
                        <td className="py-2 px-2 text-[#575C59]">{s.paymentMethod}</td>
                        <td className="py-2 pl-2 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteSale(s.id)}
                            className="p-1.5 rounded-lg text-[#575C59] hover:text-[#A70E1C] cursor-pointer"
                            aria-label="Удалить"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === "leads" && (
        <div className="aera-card p-4 overflow-x-auto space-y-3">
          <h2 className="text-[16px] font-bold">Входящие заявки с сайта (/api/order)</h2>
          <table className="w-full text-left text-[13px] border-collapse">
            <thead>
              <tr className="border-b border-[#E1E4E2] text-[#575C59]">
                <th className="py-2 pr-3 font-medium">Дата</th>
                <th className="py-2 px-2 font-medium">Клиент</th>
                <th className="py-2 px-2 font-medium">Модель / Сумма</th>
                <th className="py-2 px-2 font-medium">Канал / UTM</th>
                <th className="py-2 px-2 font-medium">Статус</th>
                <th className="py-2 pl-2 text-right font-medium">Действие</th>
              </tr>
            </thead>
            <tbody>
              {leadsList.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-[#575C59]">
                    Заявок за период нет
                  </td>
                </tr>
              ) : (
                leadsList.map((l) => (
                  <tr key={l.id} className="border-b border-[#E1E4E2]/60 last:border-0">
                    <td className="py-2 pr-3 tabular-nums">{l.leadDate}</td>
                    <td className="py-2 px-2">
                      <div className="font-medium">{l.customerName || "Клиент"}</div>
                      <div className="text-[12px] text-[#575C59] tabular-nums">{l.phone || "—"}</div>
                    </td>
                    <td className="py-2 px-2">
                      <div>{l.modelName || l.sku || "—"}</div>
                      <div className="text-[12px] text-[#575C59] tabular-nums">
                        {l.quotedAmountKgs ? `${fmt(l.quotedAmountKgs)} сом` : "—"}
                      </div>
                    </td>
                    <td className="py-2 px-2">
                      <div>{l.sourceChannel}</div>
                      {l.utmCampaign && <div className="text-[11px] text-[#575C59]">{l.utmCampaign}</div>}
                    </td>
                    <td className="py-2 px-2">
                      <select
                        value={l.status}
                        onChange={(e) => handleLeadStatus(l.id, e.target.value)}
                        className="border border-[#E1E4E2] rounded-[8px] px-2 py-1 text-[12px] bg-white"
                      >
                        <option value="new">Новый</option>
                        <option value="contacted">В работе</option>
                        <option value="won">Продан</option>
                        <option value="lost">Отказ</option>
                      </select>
                    </td>
                    <td className="py-2 pl-2 text-right">
                      {l.status !== "won" ? (
                        <button
                          type="button"
                          onClick={() => handleConvertLead(l.id)}
                          className="aera-btn-primary px-3 py-1.5 text-[12px] cursor-pointer"
                        >
                          В продажу
                        </button>
                      ) : (
                        <span className="text-[12px] text-[#17603A] font-medium">
                          {l.saleGroupId || "Оформлен"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === "sku" && (
        <div className="aera-card p-4 overflow-x-auto space-y-3">
          <div>
            <h2 className="text-[16px] font-bold">Справочник SKU и себестоимости</h2>
            <p className="text-[13px] text-[#575C59]">
              Цены синхронизированы с siteConfig.js; обновите реальную себестоимость (COGS) и остаток для точного расчёта
              прибыли.
            </p>
          </div>
          <table className="w-full text-left text-[13px] border-collapse">
            <thead>
              <tr className="border-b border-[#E1E4E2] text-[#575C59]">
                <th className="py-2 pr-3 font-medium">SKU / Название</th>
                <th className="py-2 px-2 font-medium">Цена (сом)</th>
                <th className="py-2 px-2 font-medium">Себестоимость</th>
                <th className="py-2 px-2 font-medium">Доставка</th>
                <th className="py-2 px-2 font-medium">Остаток</th>
                <th className="py-2 px-2 font-medium text-right">Маржа/шт</th>
                <th className="py-2 pl-2 text-right font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {skus.map((item, idx) => {
                const margin =
                  Number(item.listPriceKgs) - Number(item.cogsKgs) - Number(item.defaultDeliveryKgs);
                return (
                  <tr key={item.sku} className="border-b border-[#E1E4E2]/60 last:border-0">
                    <td className="py-2 pr-3">
                      <div className="font-medium">{item.name}</div>
                      <div className="text-[11px] text-[#575C59]">{item.sku}</div>
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        value={item.listPriceKgs}
                        onChange={(e) =>
                          setSkus((prev) =>
                            prev.map((s, i) => (i === idx ? { ...s, listPriceKgs: e.target.value } : s)),
                          )
                        }
                        className="w-24 border border-[#E1E4E2] rounded-[8px] px-2 py-1 tabular-nums"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        value={item.cogsKgs}
                        onChange={(e) =>
                          setSkus((prev) => prev.map((s, i) => (i === idx ? { ...s, cogsKgs: e.target.value } : s)))
                        }
                        className="w-24 border border-[#E1E4E2] rounded-[8px] px-2 py-1 tabular-nums"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        value={item.defaultDeliveryKgs}
                        onChange={(e) =>
                          setSkus((prev) =>
                            prev.map((s, i) => (i === idx ? { ...s, defaultDeliveryKgs: e.target.value } : s)),
                          )
                        }
                        className="w-20 border border-[#E1E4E2] rounded-[8px] px-2 py-1 tabular-nums"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        value={item.stockCount}
                        onChange={(e) =>
                          setSkus((prev) =>
                            prev.map((s, i) => (i === idx ? { ...s, stockCount: Number(e.target.value) || 0 } : s)),
                          )
                        }
                        className="w-16 border border-[#E1E4E2] rounded-[8px] px-2 py-1 tabular-nums"
                      />
                    </td>
                    <td className="py-2 px-2 text-right tabular-nums font-semibold text-[#17603A]">
                      {fmt(margin)} сом
                    </td>
                    <td className="py-2 pl-2 text-right">
                      <button
                        type="button"
                        onClick={() => handleSaveSku(item)}
                        disabled={!dbConfigured}
                        className="aera-btn-outline px-3 py-1 text-[12px] cursor-pointer"
                      >
                        Сохранить
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
