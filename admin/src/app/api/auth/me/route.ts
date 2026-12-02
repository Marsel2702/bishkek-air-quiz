import { NextResponse, type NextRequest } from "next/server";
import { isDbConfigured } from "@/db";
import { isRequestAuthenticated } from "@/lib/auth/guard";

export async function GET(request: NextRequest) {
  const auth = await isRequestAuthenticated(request);
  return NextResponse.json({
    ok: true,
    authenticated: auth.ok,
    totpEnabled: Boolean(String(process.env.ADMIN_TOTP_SECRET || "").trim()),
    authConfigured: Boolean(
      String(process.env.ADMIN_PASSWORD_HASH || "").trim() &&
        String(process.env.ADMIN_SESSION_SECRET || "").trim(),
    ),
    dbConfigured: isDbConfigured(),
  });
}
