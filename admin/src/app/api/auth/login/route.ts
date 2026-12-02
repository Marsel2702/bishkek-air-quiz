import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  signSessionToken,
  verifyPassword,
  verifyTotpCode,
} from "@/lib/auth/crypto";
import {
  checkAuthRateLimit,
  recordFailedAuthAttempt,
  resetAuthAttempts,
} from "@/lib/auth/rate-limit";

const loginSchema = z.object({
  password: z.string().min(1),
  totp: z.string().optional().default(""),
});

function getClientIpKey(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim().slice(0, 64);
  return req.headers.get("x-real-ip")?.trim().slice(0, 64) || "local";
}

export async function POST(request: NextRequest) {
  const passwordHash = String(process.env.ADMIN_PASSWORD_HASH || "").trim();
  const sessionSecret = String(process.env.ADMIN_SESSION_SECRET || "").trim();
  const totpSecret = String(process.env.ADMIN_TOTP_SECRET || "").trim();

  if (!passwordHash || !sessionSecret) {
    return NextResponse.json(
      {
        ok: false,
        error: "Авторизация не настроена. Запустите npm run admin:setup-auth и задайте переменные окружения.",
      },
      { status: 500 },
    );
  }

  const ipKey = getClientIpKey(request);
  const limit = await checkAuthRateLimit(ipKey);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: `Слишком много неудачных попыток. Повторите через ${Math.ceil(limit.retryAfterSec / 60)} мин.`,
      },
      { status: 429 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Некорректный JSON" }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Введите пароль" }, { status: 400 });
  }

  const passwordValid = verifyPassword(parsed.data.password, passwordHash);
  const totpValid = !totpSecret || verifyTotpCode(totpSecret, parsed.data.totp);

  if (!passwordValid || !totpValid) {
    await recordFailedAuthAttempt(ipKey);
    return NextResponse.json(
      {
        ok: false,
        error: !passwordValid ? "Неверный пароль" : "Неверный код 2FA (Google Authenticator)",
        totpRequired: Boolean(totpSecret),
      },
      { status: 401 },
    );
  }

  await resetAuthAttempts(ipKey);
  const token = signSessionToken(sessionSecret, SESSION_TTL_SECONDS);
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  return response;
}
