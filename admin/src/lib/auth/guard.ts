import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifyBearerSecret, verifySessionToken } from "./crypto";

export interface AuthGuardOptions {
  allowApiKey?: boolean;
  allowCron?: boolean;
}

export function getAuthSecret(): string {
  return String(process.env.ADMIN_SESSION_SECRET || "").trim();
}

export async function isRequestAuthenticated(
  request: NextRequest,
  options: AuthGuardOptions = {},
): Promise<{ ok: boolean; via?: "cookie" | "api_key" | "cron" }> {
  const authHeader = request.headers.get("authorization");

  if (options.allowApiKey && verifyBearerSecret(authHeader, process.env.ADMIN_API_KEY)) {
    return { ok: true, via: "api_key" };
  }
  if (options.allowCron && verifyBearerSecret(authHeader, process.env.CRON_SECRET)) {
    return { ok: true, via: "cron" };
  }

  const secret = getAuthSecret();
  const cookieToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (cookieToken && secret && verifySessionToken(cookieToken, secret)) {
    return { ok: true, via: "cookie" };
  }

  return { ok: false };
}

export async function requireAuth(
  request: NextRequest,
  options: AuthGuardOptions = {},
): Promise<NextResponse | null> {
  const res = await isRequestAuthenticated(request, options);
  if (res.ok) return null;
  return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
}

export async function hasServerSession(): Promise<boolean> {
  const secret = getAuthSecret();
  if (!secret) return false;
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return Boolean(token && verifySessionToken(token, secret));
}
