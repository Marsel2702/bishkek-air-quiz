"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  ShoppingBag,
  Megaphone,
  Search,
  Sparkles,
  Plug,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import { useDateRange, type PresetKey } from "./DateRangeContext";

const NAV_ITEMS = [
  { href: "/", label: "Обзор", icon: LayoutDashboard },
  { href: "/sales", label: "Продажи и Лиды", icon: ShoppingBag },
  { href: "/marketing", label: "Реклама и Трафик", icon: Megaphone },
  { href: "/seo-tech", label: "SEO и Сайт", icon: Search },
  { href: "/ai", label: "AI-Аналитик", icon: Sparkles },
  { href: "/connections", label: "Подключения", icon: Plug },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { preset, from, to, isDemo, setPreset, setCustomRange, setIsDemo } = useDateRange();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#111312] lg:grid lg:grid-cols-[248px_1fr]">
      {/* Десктопный сайдбар */}
      <aside className="hidden lg:flex lg:flex-col lg:justify-between border-r border-[#E1E4E2] bg-[#F3F4F3]/60 p-4 sticky top-0 h-screen">
        <div className="space-y-6">
          <Link href="/" className="flex items-center gap-3 px-2 py-1">
            <img src="/avatar-mark.svg" alt="AERA" className="h-9 w-9 rounded-[9px] shrink-0" />
            <div className="leading-tight">
              <div className="font-bold text-[17px] tracking-tight text-[#111312]">AERA Admin</div>
              <div className="text-[12px] text-[#575C59]">@aera.kg • Бишкек</div>
            </div>
          </Link>

          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-[10px] text-[14px] font-medium transition-colors ${
                    active
                      ? "bg-[#EEF5F0] text-[#17603A] font-semibold"
                      : "text-[#575C59] hover:bg-white hover:text-[#111312]"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] text-[14px] font-medium text-[#575C59] hover:bg-white hover:text-[#A70E1C] transition-colors cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
          <span>Выйти</span>
        </button>
      </aside>

      {/* Мобильная шторка навигации */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden bg-black/30" onClick={() => setMobileNavOpen(false)}>
          <div
            className="w-64 h-full bg-white border-r border-[#E1E4E2] p-4 flex flex-col justify-between"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <img src="/avatar-mark.svg" alt="AERA" className="h-8 w-8 rounded-[8px]" />
                  <span className="font-bold text-[16px]">AERA Admin</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  className="p-2 rounded-lg border border-[#E1E4E2]"
                  aria-label="Закрыть меню"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <nav className="space-y-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileNavOpen(false)}
                      className={`flex items-center gap-3 px-3 py-2.5 rounded-[10px] text-[14px] font-medium ${
                        active ? "bg-[#EEF5F0] text-[#17603A] font-semibold" : "text-[#575C59]"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] text-[14px] font-medium text-[#A70E1C] border border-[#E1E4E2]"
            >
              <LogOut className="h-4 w-4" />
              <span>Выйти</span>
            </button>
          </div>
        </div>
      )}

      {/* Правая область: верхняя панель фильтров + контент */}
      <div className="min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#E1E4E2] px-4 py-3 lg:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="lg:hidden p-2 rounded-[10px] border border-[#E1E4E2] bg-white"
                aria-label="Открыть меню"
              >
                <Menu className="h-4 w-4" />
              </button>

              {/* Выбор периода */}
              <div className="inline-flex items-center rounded-[10px] border border-[#E1E4E2] bg-[#F3F4F3] p-0.5">
                {(["7d", "14d", "30d", "90d"] as Exclude<PresetKey, "custom">[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPreset(key)}
                    className={`px-2.5 py-1.5 text-[12px] font-semibold rounded-[8px] cursor-pointer transition-colors ${
                      preset === key
                        ? "bg-white text-[#111312] border border-[#E1E4E2]"
                        : "text-[#575C59] hover:text-[#111312]"
                    }`}
                  >
                    {key.replace("d", "д")}
                  </button>
                ))}
              </div>

              <div className="hidden sm:flex items-center gap-1.5 text-[13px]">
                <input
                  type="date"
                  value={from}
                  onChange={(e) => setCustomRange(e.target.value, to)}
                  className="border border-[#E1E4E2] rounded-[8px] px-2 py-1 text-[12px] bg-white tabular-nums"
                  aria-label="Дата начала"
                />
                <span className="text-[#575C59]">—</span>
                <input
                  type="date"
                  value={to}
                  onChange={(e) => setCustomRange(from, e.target.value)}
                  className="border border-[#E1E4E2] rounded-[8px] px-2 py-1 text-[12px] bg-white tabular-nums"
                  aria-label="Дата конца"
                />
              </div>
            </div>

            {/* Переключатель Боевые / Демо */}
            <div className="flex items-center gap-2">
              <div
                className="inline-flex items-center rounded-[10px] border border-[#E1E4E2] bg-[#F3F4F3] p-0.5"
                role="group"
                aria-label="Режим данных"
              >
                <button
                  type="button"
                  onClick={() => setIsDemo(false)}
                  className={`px-3 py-1.5 text-[12px] font-semibold rounded-[8px] cursor-pointer transition-colors ${
                    !isDemo ? "bg-[#17603A] text-white" : "text-[#575C59] hover:text-[#111312]"
                  }`}
                >
                  Боевые
                </button>
                <button
                  type="button"
                  onClick={() => setIsDemo(true)}
                  className={`px-3 py-1.5 text-[12px] font-semibold rounded-[8px] cursor-pointer transition-colors ${
                    isDemo ? "bg-[#111312] text-white" : "text-[#575C59] hover:text-[#111312]"
                  }`}
                >
                  Демо
                </button>
              </div>
            </div>
          </div>

          {/* Мобильные даты */}
          <div className="mt-2 flex sm:hidden items-center gap-1.5 text-[12px]">
            <input
              type="date"
              value={from}
              onChange={(e) => setCustomRange(e.target.value, to)}
              className="flex-1 min-w-0 border border-[#E1E4E2] rounded-[8px] px-2 py-1 bg-white tabular-nums"
              aria-label="Дата начала"
            />
            <span className="text-[#575C59]">—</span>
            <input
              type="date"
              value={to}
              onChange={(e) => setCustomRange(from, e.target.value)}
              className="flex-1 min-w-0 border border-[#E1E4E2] rounded-[8px] px-2 py-1 bg-white tabular-nums"
              aria-label="Дата конца"
            />
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1360px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
