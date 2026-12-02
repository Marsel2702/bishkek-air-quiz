import { NextResponse } from "next/server";
import { getRawSql, isDbConfigured } from "@/db";

export async function GET() {
  const dbConfigured = isDbConfigured();
  let dbReachable = false;
  if (dbConfigured) {
    try {
      const sql = getRawSql();
      await sql`SELECT 1`;
      dbReachable = true;
    } catch {
      dbReachable = false;
    }
  }
  return NextResponse.json({
    ok: true,
    service: "aera-admin",
    dbConfigured,
    dbReachable,
    timestamp: new Date().toISOString(),
  });
}
