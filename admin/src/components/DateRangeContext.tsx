"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";

export type PresetKey = "7d" | "14d" | "30d" | "90d" | "custom";

interface DateRangeContextValue {
  preset: PresetKey;
  from: string;
  to: string;
  isDemo: boolean;
  setPreset: (preset: PresetKey) => void;
  setCustomRange: (from: string, to: string) => void;
  setIsDemo: (demo: boolean) => void;
}

function getBishkekDateStr(daysAgo = 0): string {
  const d = new Date(Date.now() + 6 * 3600 * 1000);
  d.setUTCDate(d.getUTCDate() - daysAgo);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

const DateRangeContext = createContext<DateRangeContextValue | null>(null);

export function DateRangeProvider({ children }: { children: React.ReactNode }) {
  const [preset, setPresetState] = useState<PresetKey>("30d");
  const [from, setFrom] = useState<string>(() => getBishkekDateStr(29));
  const [to, setTo] = useState<string>(() => getBishkekDateStr(0));
  const [isDemo, setIsDemoState] = useState<boolean>(false);

  useEffect(() => {
    try {
      const savedDemo = window.localStorage.getItem("aera_admin_demo");
      if (savedDemo === "true") setIsDemoState(true);
    } catch {
      // ignore
    }
  }, []);

  const setPreset = (next: PresetKey) => {
    setPresetState(next);
    if (next === "custom") return;
    const daysMap: Record<Exclude<PresetKey, "custom">, number> = {
      "7d": 6,
      "14d": 13,
      "30d": 29,
      "90d": 89,
    };
    setTo(getBishkekDateStr(0));
    setFrom(getBishkekDateStr(daysMap[next]));
  };

  const setCustomRange = (nextFrom: string, nextTo: string) => {
    setPresetState("custom");
    setFrom(nextFrom);
    setTo(nextTo);
  };

  const setIsDemo = (demo: boolean) => {
    setIsDemoState(demo);
    try {
      window.localStorage.setItem("aera_admin_demo", demo ? "true" : "false");
    } catch {
      // ignore
    }
  };

  const value = useMemo(
    () => ({ preset, from, to, isDemo, setPreset, setCustomRange, setIsDemo }),
    [preset, from, to, isDemo],
  );

  return <DateRangeContext.Provider value={value}>{children}</DateRangeContext.Provider>;
}

export function useDateRange(): DateRangeContextValue {
  const ctx = useContext(DateRangeContext);
  if (!ctx) throw new Error("useDateRange must be used inside DateRangeProvider");
  return ctx;
}
