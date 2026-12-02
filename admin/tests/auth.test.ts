import test from "node:test";
import assert from "node:assert/strict";
import {
  buildTotpUri,
  generateTotpCode,
  generateTotpSecret,
  hashPassword,
  signSessionToken,
  verifyBearerSecret,
  verifyPassword,
  verifySessionToken,
  verifyTotpCode,
} from "../src/lib/auth/crypto";
import { isPublicPath } from "../src/lib/auth/public-paths";

test("hashPassword & verifyPassword validate scrypt hashes safely", () => {
  const hash = hashPassword("AeraBishkek!2026");
  assert.ok(hash.startsWith("scrypt:"));
  assert.equal(hash.includes("$"), false);
  assert.equal(verifyPassword("AeraBishkek!2026", hash), true);
  assert.equal(verifyPassword("AeraBishkek!2026", hash.replaceAll(":", "$")), true);
  assert.equal(verifyPassword("wrong-password", hash), false);
  assert.equal(verifyPassword("AeraBishkek!2026", "invalid-format"), false);
});

test("signSessionToken & verifySessionToken enforce signature and expiration", () => {
  const secret = "0123456789abcdef0123456789abcdef";
  const now = 1_760_000_000_000;
  const token = signSessionToken(secret, 3600, now);

  assert.equal(verifySessionToken(token, secret, now + 1000), true);
  assert.equal(verifySessionToken(token, secret, now + 3601 * 1000), false);
  assert.equal(verifySessionToken(token + "x", secret, now + 1000), false);
  assert.equal(verifySessionToken(token, "different-secret", now + 1000), false);
});

test("RFC 6238 TOTP generates and verifies 6-digit codes within +/-1 step window", () => {
  const secret = generateTotpSecret();
  const uri = buildTotpUri(secret);
  assert.ok(uri.startsWith("otpauth://totp/"));

  const now = 1_760_000_000_000;
  const code = generateTotpCode(secret, now, 0);
  assert.match(code, /^\d{6}$/);
  assert.equal(verifyTotpCode(secret, code, now), true);
  assert.equal(verifyTotpCode(secret, code, now + 30_000), true);
  assert.equal(verifyTotpCode(secret, code, now + 120_000), false);
  assert.equal(verifyTotpCode(secret, "000000", now), code === "000000");
});

test("verifyBearerSecret validates API key and cron tokens strictly", () => {
  const secret = "aera_api_secret_12345";
  assert.equal(verifyBearerSecret("Bearer aera_api_secret_12345", secret), true);
  assert.equal(verifyBearerSecret("bearer aera_api_secret_12345", secret), true);
  assert.equal(verifyBearerSecret("Bearer wrong", secret), false);
  assert.equal(verifyBearerSecret("Basic abc", secret), false);
  assert.equal(verifyBearerSecret(null, secret), false);
  assert.equal(verifyBearerSecret("Bearer any", ""), false);
});

test("isPublicPath allows /login, /api/auth/me and /api/health, and protects /api/overview and /", () => {
  assert.equal(isPublicPath("/login"), true);
  assert.equal(isPublicPath("/api/auth/login"), true);
  assert.equal(isPublicPath("/api/auth/logout"), true);
  assert.equal(isPublicPath("/api/auth/me"), true);
  assert.equal(isPublicPath("/api/health"), true);
  assert.equal(isPublicPath("/api/overview"), false);
  assert.equal(isPublicPath("/api/sales"), false);
  assert.equal(isPublicPath("/"), false);
});
