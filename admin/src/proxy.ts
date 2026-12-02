import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifyBearerSecret, verifySessionToken } from "@/lib/auth/crypto";
import { isPublicPath } from "@/lib/auth/public-paths";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  const secret = String(process.env.ADMIN_SESSION_SECRET || "").trim();
  const cookieToken = request.cookies.get(SESSION_COOKIE_NAME)?.value || "";
  const cookieValid = Boolean(secret && cookieToken && verifySessionToken(cookieToken, secret));

  if (pathname.startsWith("/api/")) {
    const authHeader = request.headers.get("authorization");
    const isApiKeyValid =
      (pathname.startsWith("/api/export") || pathname.startsWith("/api/sync/")) &&
      verifyBearerSecret(authHeader, process.env.ADMIN_API_KEY);
    const isCronValid =
      (pathname === "/api/sync/cron" || pathname === "/api/ai/weekly-digest") &&
      verifyBearerSecret(authHeader, process.env.CRON_SECRET);

    if (cookieValid || isApiKeyValid || isCronValid) {
      return NextResponse.next();
    }
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  if (!cookieValid) {
    const loginUrl = new URL("/login", request.url);
    if (pathname !== "/") {
      loginUrl.searchParams.set("next", pathname);
    }
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt|avatar-mark.svg).*)"],
};
