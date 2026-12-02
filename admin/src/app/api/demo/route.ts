import { NextResponse, type NextRequest } from "next/server";
import { isDbConfigured } from "@/db";
import { requireAuth } from "@/lib/auth/guard";
import { clearDemoData, seedDemoData } from "@/lib/demo-seed";

export async function POST(request: NextRequest) {
  const denied = await requireAuth(request);
  if (denied) return denied;
  if (!isDbConfigured()) {
    return NextResponse.json({ ok: false, error: "DATABASE_URL не настроен" }, { status: 503 });
  }

  const result = await seedDemoData();
  return NextResponse.json({ ok: true, seeded: result });
}

export async function DELETE(request: NextRequest) {
  const denied = await requireAuth(request);
  if (denied) return denied;
  if (!isDbConfigured()) {
    return NextResponse.json({ ok: false, error: "DATABASE_URL не настроен" }, { status: 503 });
  }

  const deleted = await clearDemoData();
  return NextResponse.json({ ok: true, deleted });
}
