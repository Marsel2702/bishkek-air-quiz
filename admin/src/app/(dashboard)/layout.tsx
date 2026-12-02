import React from "react";
import { AdminShell } from "@/components/AdminShell";
import { DateRangeProvider } from "@/components/DateRangeContext";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <DateRangeProvider>
      <AdminShell>{children}</AdminShell>
    </DateRangeProvider>
  );
}
