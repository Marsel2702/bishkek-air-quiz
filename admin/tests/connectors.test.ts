import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { parseCsvText, processImportPayload } from "../src/lib/connectors/csv-import";
import { mergeGa4Reports } from "../src/lib/connectors/ga4";
import { createGoogleJwt, parseServiceAccountJson } from "../src/lib/connectors/google-auth";
import { normalizeGscRows } from "../src/lib/connectors/gsc";
import { normalizeMetaAccountId, normalizeMetaInsightsRow } from "../src/lib/connectors/meta-ads";
import { runWithParallelIsolation } from "../src/lib/connectors/orchestrator";
import { normalizeVercelDeployments } from "../src/lib/connectors/vercel";

test("normalizeMetaInsightsRow converts USD to KGS and extracts leads, messaging, purchases", () => {
  assert.equal(normalizeMetaAccountId("123456"), "act_123456");
  assert.equal(normalizeMetaAccountId("act_123456"), "act_123456");

  const row = normalizeMetaInsightsRow(
    {
      date_start: "2026-12-01",
      campaign_id: "cmp_1",
      campaign_name: "Смог Бишкек",
      adset_name: "Широкая",
      ad_name: "Дымовой тест",
      spend: "4.50",
      impressions: "1500",
      reach: "1200",
      clicks: "45",
      ctr: "3.0",
      cpc: "0.10",
      cpm: "3.00",
      actions: [
        { action_type: "lead", value: "2" },
        { action_type: "onsite_conversion.messaging_conversation_started_7d", value: "3" },
        { action_type: "purchase", value: "1" },
      ],
    },
    87.5,
  );

  assert.equal(row.metricDate, "2026-12-01");
  assert.equal(row.spendUsd, "4.5000");
  assert.equal(row.fxRateUsed, "87.5000");
  assert.equal(row.spendKgs, "393.75");
  assert.equal(row.leadsCount, 2);
  assert.equal(row.messagingStarted, 3);
  assert.equal(row.purchasesReported, 1);
});

test("mergeGa4Reports merges YYYYMMDD traffic and site conversion events cleanly", () => {
  const merged = mergeGa4Reports(
    [
      {
        dimensionValues: [{ value: "20261201" }, { value: "ig / paid" }, { value: "cmp_1" }],
        metricValues: [
          { value: "80" },
          { value: "70" },
          { value: "60" },
          { value: "50" },
          { value: "95.5" },
          { value: "140" },
        ],
      },
    ],
    [
      {
        dimensionValues: [
          { value: "20261201" },
          { value: "ig / paid" },
          { value: "cmp_1" },
          { value: "generate_lead" },
        ],
        metricValues: [{ value: "4" }],
      },
      {
        dimensionValues: [
          { value: "20261201" },
          { value: "ig / paid" },
          { value: "cmp_1" },
          { value: "whatsapp_click" },
        ],
        metricValues: [{ value: "6" }],
      },
    ],
  );

  assert.equal(merged.length, 1);
  assert.equal(merged[0].metricDate, "2026-12-01");
  assert.equal(merged[0].sessions, 80);
  assert.equal(merged[0].generateLead, 4);
  assert.equal(merged[0].whatsappClick, 6);
});

test("normalizeGscRows extracts clean relative paths from full URLs", () => {
  const rows = normalizeGscRows([
    {
      keys: ["2026-12-01", "очиститель воздуха бишкек", "https://aera-kg.vercel.app/quiz.html?ref=1"],
      clicks: 12,
      impressions: 120,
      ctr: 0.1,
      position: 4.5,
    },
  ]);

  assert.equal(rows.length, 1);
  assert.equal(rows[0].page, "/quiz.html?ref=1");
  assert.equal(rows[0].clicks, 12);
  assert.equal(rows[0].position, "4.50");
});

test("normalizeVercelDeployments computes Bishkek date, build duration, and errorCount", () => {
  const rows = normalizeVercelDeployments([
    {
      uid: "dpl_1",
      readyState: "READY",
      url: "aera-kg.vercel.app",
      created: Date.UTC(2026, 11, 1, 20, 0, 0), // 2026-12-02 02:00 Bishkek
      buildingAt: Date.UTC(2026, 11, 1, 20, 0, 5),
      ready: Date.UTC(2026, 11, 1, 20, 0, 20),
      meta: { githubCommitSha: "abc1234567890", githubCommitMessage: "deploy" },
    },
    {
      uid: "dpl_2",
      readyState: "ERROR",
      created: Date.UTC(2026, 11, 1, 10, 0, 0),
    },
  ]);

  assert.equal(rows.length, 2);
  assert.equal(rows[0].snapshotDate, "2026-12-02");
  assert.equal(rows[0].buildDurationMs, 15000);
  assert.equal(rows[0].errorCount, 0);
  assert.equal(rows[1].errorCount, 1);
});

test("parseServiceAccountJson & createGoogleJwt produce valid 3-part RS256 JWT", () => {
  const { privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" },
  });

  const escapedJson = JSON.stringify({
    client_email: "aera-analytics@example.iam.gserviceaccount.com",
    private_key: privateKey.replace(/\n/g, "\\n"),
  });

  const sa = parseServiceAccountJson(escapedJson);
  assert.ok(sa);
  const jwt = createGoogleJwt(sa, ["https://www.googleapis.com/auth/analytics.readonly"], 1_760_000_000);
  const parts = jwt.split(".");
  assert.equal(parts.length, 3);
  const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as { iss: string; exp: number };
  assert.equal(payload.iss, "aera-analytics@example.iam.gserviceaccount.com");
  assert.equal(payload.exp, 1_760_003_600);
});

test("parseCsvText & processImportPayload dryRun handle BOM, semicolons, quotes, and Russian headers", async () => {
  const csv = [
    '\uFEFF"Дата";"Название кампании";"Расход USD";"Клики";"Лиды"',
    '"2026-12-01";"Смог • Бишкек";"5,50";"42";"3"',
    '"bad-date";"Broken";"1.00";"1";"0"',
  ].join("\n");

  const parsed = parseCsvText(csv);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0]["название кампании"], "Смог • Бишкек");

  const dry = await processImportPayload({
    target: "meta_ads",
    format: "csv",
    content: csv,
    dryRun: true,
    isDemo: false,
    fxRateOverride: 88,
  });

  assert.equal(dry.totalRows, 2);
  assert.equal(dry.validRows, 1);
  assert.equal(dry.errors.length, 1);
  assert.equal(dry.preview[0].spendKgs, "484.00");
});

test("runWithParallelIsolation isolates failing and timed-out connectors", async () => {
  const results = await runWithParallelIsolation(
    [
      {
        platform: "meta_ads",
        run: async () => ({ platform: "meta_ads", status: "ok", rowsUpserted: 5, durationMs: 10 }),
      },
      {
        platform: "ga4",
        run: async () => {
          throw new Error("GA4 quota exceeded");
        },
      },
      {
        platform: "gsc",
        run: () => new Promise(() => {}), // hangs forever -> timed out
      },
    ],
    40,
  );

  assert.equal(results.length, 3);
  assert.equal(results[0].status, "ok");
  assert.equal(results[0].rowsUpserted, 5);
  assert.equal(results[1].status, "error");
  assert.match(results[1].error || "", /GA4 quota/);
  assert.equal(results[2].status, "error");
  assert.match(results[2].error || "", /timed out/);
});
