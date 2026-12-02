"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Lock, ShieldCheck } from "lucide-react";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next") || "/";
  const safeNext =
    rawNext.startsWith("/") && !rawNext.startsWith("//") && !rawNext.startsWith("/\\")
      ? rawNext
      : "/";

  const [password, setPassword] = useState("");
  const [totp, setTotp] = useState("");
  const [totpEnabled, setTotpEnabled] = useState(false);
  const [authConfigured, setAuthConfigured] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data) => {
        if (data?.authenticated) {
          router.replace(safeNext);
          return;
        }
        setTotpEnabled(Boolean(data?.totpEnabled));
        setAuthConfigured(data?.authConfigured !== false);
      })
      .catch(() => {});
  }, [router, safeNext]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, totp }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        if (data?.totpRequired) setTotpEnabled(true);
        setError(data?.error || "Ошибка входа");
        return;
      }
      router.push(safeNext);
      router.refresh();
    } catch {
      setError("Не удалось подключиться к серверу");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F3F4F3] flex items-center justify-center p-4">
      <div className="w-full max-w-[400px] aera-card p-6 sm:p-8 space-y-6">
        <div className="flex items-center gap-3">
          <img src="/avatar-mark.svg" alt="AERA" className="h-10 w-10 rounded-[10px]" />
          <div>
            <h1 className="text-[20px] font-bold tracking-tight text-[#111312]">AERA Admin</h1>
            <p className="text-[13px] text-[#575C59]">Приватный доступ владельца</p>
          </div>
        </div>

        {!authConfigured && (
          <div className="rounded-[10px] border border-[#E1E4E2] bg-[#F3F4F3] p-3 text-[13px] text-[#575C59]">
            Пароль ещё не задан в env. Выполните <code className="text-[#111312] font-semibold">npm run admin:setup-auth</code> и
            добавьте переменные в <code className="text-[#111312] font-semibold">admin/.env.local</code>.
          </div>
        )}

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="admin-password" className="block text-[13px] font-medium text-[#111312]">
              Пароль владельца
            </label>
            <div className="relative">
              <input
                id="admin-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoFocus
                placeholder="••••••••••••"
                className="aera-input pr-9"
              />
              <Lock className="h-4 w-4 text-[#575C59] absolute right-3 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          {totpEnabled && (
            <div className="space-y-1.5">
              <label htmlFor="admin-totp" className="block text-[13px] font-medium text-[#111312]">
                Код 2FA (Google Authenticator)
              </label>
              <div className="relative">
                <input
                  id="admin-totp"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={totp}
                  onChange={(e) => setTotp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  required
                  placeholder="000000"
                  className="aera-input pr-9 tabular-nums tracking-widest"
                />
                <ShieldCheck className="h-4 w-4 text-[#17603A] absolute right-3 top-1/2 -translate-y-1/2" />
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-[10px] border border-[#A70E1C]/25 bg-[#FDF2F3] px-3 py-2 text-[13px] text-[#A70E1C]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full aera-btn-primary py-2.5 text-[14px] cursor-pointer"
          >
            {loading ? "Проверка..." : "Войти в панель"}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F3F4F3]" />}>
      <LoginForm />
    </Suspense>
  );
}
