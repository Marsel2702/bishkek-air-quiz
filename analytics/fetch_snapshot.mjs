#!/usr/bin/env node
/**
 * AERA Bishkek — CLI-выгрузка срезов аналитики из /api/export (JSON или CSV с UTF-8 BOM).
 */
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const DEFAULT_DATASETS = ["daily_funnel", "channel_romi", "unit_economics", "sales", "leads"];

function printHelp() {
  console.log(`Использование:
  node analytics/fetch_snapshot.mjs [опции]

Опции:
  --help                 Показать эту справку
  --url <url>            URL админ-панели (или env ADMIN_BASE_URL, по умолчанию http://localhost:3001)
  --api-key <key>        Bearer-ключ (или env ADMIN_API_KEY / admin/.env.local)
  --from <YYYY-MM-DD>    Дата начала (по умолчанию -30 дней по Бишкеку)
  --to <YYYY-MM-DD>      Дата окончания (по умолчанию сегодня по Бишкеку)
  --format <csv|json>    Формат выгрузки (по умолчанию csv)
  --datasets <list>      Список через запятую (по умолчанию: ${DEFAULT_DATASETS.join(",")})
  --demo <true|false>    Демо-данные (по умолчанию false)
  --out-dir <dir>        Папка сохранения (по умолчанию analytics/exports)
`);
}

function loadLocalEnvFallback() {
  const candidates = [
    path.resolve(process.cwd(), "admin/.env.local"),
    path.resolve(process.cwd(), ".env"),
  ];
  for (const envPath of candidates) {
    if (!fs.existsSync(envPath)) continue;
    for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/, "$2");
      if (key && process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  }
}

function getArg(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) return process.argv[idx + 1];
  const eqPrefix = `${flag}=`;
  const found = process.argv.find((a) => a.startsWith(eqPrefix));
  return found ? found.slice(eqPrefix.length) : null;
}

function getBishkekDate(daysAgo = 0) {
  const d = new Date(Date.now() + 6 * 3600 * 1000);
  d.setUTCDate(d.getUTCDate() - daysAgo);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

async function main() {
  if (process.argv.includes("--help") || process.argv.includes("-h")) {
    printHelp();
    return;
  }

  loadLocalEnvFallback();

  const baseUrl = (getArg("--url") || process.env.ADMIN_BASE_URL || "http://localhost:3001").replace(/\/+$/, "");
  const apiKey = (getArg("--api-key") || process.env.ADMIN_API_KEY || "").trim();
  if (!apiKey) {
    console.error("Ошибка: не задан ADMIN_API_KEY (передайте --api-key или задайте в env / admin/.env.local).");
    process.exit(1);
  }

  const from = getArg("--from") || getBishkekDate(29);
  const to = getArg("--to") || getBishkekDate(0);
  const format = getArg("--format") === "json" ? "json" : "csv";
  const demo = getArg("--demo") === "true" ? "true" : "false";
  const datasetsRaw = getArg("--datasets");
  const datasets = datasetsRaw
    ? datasetsRaw.split(",").map((s) => s.trim()).filter(Boolean)
    : DEFAULT_DATASETS;
  const outDir = path.resolve(process.cwd(), getArg("--out-dir") || "analytics/exports");

  fs.mkdirSync(outDir, { recursive: true });

  for (const dataset of datasets) {
    const qs = new URLSearchParams({ dataset, format, from, to, demo });
    const url = `${baseUrl}/api/export?${qs.toString()}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error(`[FAIL] ${dataset}: HTTP ${res.status} ${errText.slice(0, 150)}`);
      continue;
    }

    const bodyText = await res.text();
    const outFile = path.join(outDir, `${dataset}_${from}_${to}.${format}`);
    fs.writeFileSync(outFile, bodyText, "utf8");
    console.log(`[OK] ${dataset} -> ${outFile}`);
  }
}

main().catch((err) => {
  console.error("[FATAL]", err instanceof Error ? err.message : err);
  process.exit(1);
});
