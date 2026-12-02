import { readFileSync } from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import dotenv from "dotenv";
import { getDb, getRawSql, isDbConfigured } from "../src/db";
import { appSettings, skuCatalog } from "../src/db/schema";
import { DEFAULT_APP_SETTINGS, SKU_DEFAULTS } from "../src/db/sku-defaults";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });
dotenv.config({ path: path.resolve(process.cwd(), ".env") });

function splitSqlStatements(sqlText: string): string[] {
  const withoutLineComments = sqlText
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");
  return withoutLineComments
    .split(/;\s*(?:\r?\n|$)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

async function main() {
  if (!isDbConfigured()) {
    console.error("[db:init] Ошибка: переменная DATABASE_URL не задана в admin/.env.local");
    process.exit(1);
  }

  const schemaOnly = process.argv.includes("--schema-only");

  console.log("[db:init] Применяем схему Drizzle к Neon PostgreSQL...");
  execSync("npx drizzle-kit push --force", {
    stdio: "inherit",
    env: process.env,
  });

  if (schemaOnly) {
    console.log("[db:init] Схема применена (--schema-only).");
    return;
  }

  console.log("[db:init] Создаём/обновляем аналитические SQL Views...");
  const viewsPath = path.resolve(process.cwd(), "src/db/views.sql");
  const viewsSql = readFileSync(viewsPath, "utf8");
  const statements = splitSqlStatements(viewsSql);
  const rawSql = getRawSql();
  for (const stmt of statements) {
    await rawSql.query(stmt);
  }

  console.log("[db:init] Заполняем sku_catalog из актуальных цен siteConfig.js...");
  const db = getDb();
  for (const item of SKU_DEFAULTS) {
    await db
      .insert(skuCatalog)
      .values(item)
      .onConflictDoUpdate({
        target: skuCatalog.sku,
        set: {
          modelId: item.modelId,
          name: item.name,
          packageType: item.packageType,
          listPriceKgs: item.listPriceKgs,
          stockCount: item.stockCount,
          updatedAt: new Date(),
        },
      });
  }

  console.log("[db:init] Инициализируем настройки по умолчанию (app_settings)...");
  for (const [key, valueJson] of Object.entries(DEFAULT_APP_SETTINGS)) {
    await db
      .insert(appSettings)
      .values({ key, valueJson })
      .onConflictDoNothing({ target: appSettings.key });
  }

  console.log("[db:init] Готово! База данных, SQL Views и справочник SKU настроены.");
}

main().catch((err) => {
  console.error("[db:init] Сбой:", err);
  process.exit(1);
});
