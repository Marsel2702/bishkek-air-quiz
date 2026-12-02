import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import * as schema from "./schema";

type AdminDb = NeonHttpDatabase<typeof schema>;

let cachedDb: AdminDb | null = null;
let cachedSql: NeonQueryFunction<false, false> | null = null;

export function isDbConfigured(): boolean {
  return Boolean(String(process.env.DATABASE_URL || "").trim());
}

export function getRawSql(): NeonQueryFunction<false, false> {
  if (!cachedSql) {
    const url = String(process.env.DATABASE_URL || "").trim();
    if (!url) {
      throw new Error("DATABASE_URL is not configured");
    }
    cachedSql = neon(url);
  }
  return cachedSql;
}

export function getDb(): AdminDb {
  if (!cachedDb) {
    cachedDb = drizzle(getRawSql(), { schema });
  }
  return cachedDb;
}

export { schema };
