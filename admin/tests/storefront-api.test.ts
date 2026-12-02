import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const collectHandler = require("../../api/collect.js");
const orderHandler = require("../../api/order.js");

function makeRes() {
  return {
    statusCode: 0,
    headers: {} as Record<string, string>,
    body: "",
    setHeader(k: string, v: string) {
      this.headers[k] = v;
    },
    end(s = "") {
      this.body = s;
    },
  };
}

test("/api/collect blocks foreign origin, ignores bots (204), rejects >4KB (413), and skips gracefully without DATABASE_URL", async () => {
  const prevDb = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;

  try {
    // 1. Чужой Origin -> 403
    const resForeign = makeRes();
    await collectHandler(
      {
        method: "POST",
        headers: {
          host: "aera-kg.vercel.app",
          origin: "https://evil.example.com",
          "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0",
        },
        body: { event_type: "pageview", path: "/" },
      },
      resForeign,
    );
    assert.equal(resForeign.statusCode, 403);

    // 2. Бот User-Agent -> 204
    const resBot = makeRes();
    await collectHandler(
      {
        method: "POST",
        headers: {
          host: "aera-kg.vercel.app",
          origin: "https://aera-kg.vercel.app",
          "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
        },
        body: { event_type: "pageview", path: "/" },
      },
      resBot,
    );
    assert.equal(resBot.statusCode, 204);

    // 3. Превышение 4 KB -> 413
    const resBig = makeRes();
    await collectHandler(
      {
        method: "POST",
        headers: {
          host: "aera-kg.vercel.app",
          origin: "https://aera-kg.vercel.app",
          "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0",
        },
        body: { event_type: "pageview", path: "/" + "a".repeat(4200) },
      },
      resBig,
    );
    assert.equal(resBig.statusCode, 413);

    // 4. Валидный запрос без DATABASE_URL -> 200 skipped
    const resOk = makeRes();
    await collectHandler(
      {
        method: "POST",
        headers: {
          host: "aera-kg.vercel.app",
          origin: "https://aera-kg.vercel.app",
          "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0",
        },
        body: { event_type: "web_vital", path: "/", device_type: "mobile", lcp_ms: 1420, cls: 0.02, inp_ms: 88 },
      },
      resOk,
    );
    assert.equal(resOk.statusCode, 200);
    assert.deepEqual(JSON.parse(resOk.body), { ok: true, skipped: true });
  } finally {
    if (prevDb !== undefined) process.env.DATABASE_URL = prevDb;
  }
});

test("/api/order helpers deriveSourceChannel & inferSku map AERA products accurately", () => {
  assert.equal(orderHandler.deriveSourceChannel({ fbclid: "abc" }), "meta_ads");
  assert.equal(orderHandler.deriveSourceChannel({ utm_source: "ig", utm_medium: "paid" }), "meta_ads");
  assert.equal(orderHandler.deriveSourceChannel({ utm_source: "ig" }), "instagram_organic");
  assert.equal(orderHandler.deriveSourceChannel({ utm_source: "lalafo" }), "lalafo");
  assert.equal(orderHandler.deriveSourceChannel({}), "direct");

  assert.equal(orderHandler.inferSku("AERA Compact", "Базовый"), "AR-6614");
  assert.equal(orderHandler.inferSku("AERA Sense", "Базовый"), "AR-6662");
  assert.equal(orderHandler.inferSku("AERA Sense", "Плюс"), "AR-6662-PLUS");
  assert.equal(orderHandler.inferSku("AERA Pro X", "Базовый"), "AR-669");
  assert.equal(orderHandler.inferSku("AERA Pro X", "Плюс с запасным фильтром"), "AR-669-PLUS");
});
