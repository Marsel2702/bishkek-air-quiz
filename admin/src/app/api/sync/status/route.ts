import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth/guard";
import { getIntegrationStatuses } from "@/lib/connectors/orchestrator";

export async function GET(request: NextRequest) {
  const denied = await requireAuth(request);
  if (denied) return denied;

  const status = await getIntegrationStatuses();
  return NextResponse.json({ ok: true, ...status });
}
