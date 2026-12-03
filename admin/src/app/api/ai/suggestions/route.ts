import { NextResponse, type NextRequest } from "next/server";
import { resolveDateRange } from "@/lib/analytics/metrics";
import { requireAuth } from "@/lib/auth/guard";
import { generateContextualPrompts } from "@/lib/ai/suggestions";

export const maxDuration = 30;

export async function GET(request: NextRequest) {
  const denied = await requireAuth(request);
  if (denied) return denied;

  const sp = request.nextUrl.searchParams;
  const range = resolveDateRange(sp.get("from"), sp.get("to"));
  const isDemo = sp.get("demo") === "true" || sp.get("demo") === "1";
  const forceRefresh = sp.get("refresh") === "1" || sp.get("refresh") === "true";

  const result = await generateContextualPrompts({
    from: range.from,
    to: range.to,
    isDemo,
    forceRefresh,
  });

  return NextResponse.json({
    ok: true,
    from: range.from,
    to: range.to,
    ...result,
  });
}
