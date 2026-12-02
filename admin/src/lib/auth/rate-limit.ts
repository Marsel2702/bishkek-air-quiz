import { eq } from "drizzle-orm";
import { getDb, isDbConfigured } from "@/db";
import { authAttempts } from "@/db/schema";

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;

const memoryAttempts = new Map<string, { failedCount: number; lockedUntil: number | null }>();

export async function checkAuthRateLimit(ipKey: string): Promise<{ allowed: boolean; retryAfterSec: number }> {
  const now = Date.now();
  if (!isDbConfigured()) {
    const rec = memoryAttempts.get(ipKey);
    if (rec?.lockedUntil && rec.lockedUntil > now) {
      return { allowed: false, retryAfterSec: Math.ceil((rec.lockedUntil - now) / 1000) };
    }
    return { allowed: true, retryAfterSec: 0 };
  }

  try {
    const db = getDb();
    const rows = await db.select().from(authAttempts).where(eq(authAttempts.ipKey, ipKey)).limit(1);
    const row = rows[0];
    if (row?.lockedUntil && row.lockedUntil.getTime() > now) {
      return {
        allowed: false,
        retryAfterSec: Math.ceil((row.lockedUntil.getTime() - now) / 1000),
      };
    }
    return { allowed: true, retryAfterSec: 0 };
  } catch {
    return { allowed: true, retryAfterSec: 0 };
  }
}

export async function recordFailedAuthAttempt(ipKey: string): Promise<void> {
  const now = Date.now();
  if (!isDbConfigured()) {
    const prev = memoryAttempts.get(ipKey) ?? { failedCount: 0, lockedUntil: null };
    const nextCount = prev.failedCount + 1;
    const lockedUntil = nextCount >= MAX_FAILED_ATTEMPTS ? now + LOCK_DURATION_MS : null;
    memoryAttempts.set(ipKey, { failedCount: nextCount, lockedUntil });
    return;
  }

  try {
    const db = getDb();
    const rows = await db.select().from(authAttempts).where(eq(authAttempts.ipKey, ipKey)).limit(1);
    const prevCount = rows[0]?.lockedUntil && rows[0].lockedUntil.getTime() < now ? 0 : rows[0]?.failedCount ?? 0;
    const nextCount = prevCount + 1;
    const lockedUntil = nextCount >= MAX_FAILED_ATTEMPTS ? new Date(now + LOCK_DURATION_MS) : null;

    await db
      .insert(authAttempts)
      .values({
        ipKey,
        failedCount: nextCount,
        lockedUntil,
        updatedAt: new Date(now),
      })
      .onConflictDoUpdate({
        target: authAttempts.ipKey,
        set: {
          failedCount: nextCount,
          lockedUntil,
          updatedAt: new Date(now),
        },
      });
  } catch {
    // Non-blocking
  }
}

export async function resetAuthAttempts(ipKey: string): Promise<void> {
  memoryAttempts.delete(ipKey);
  if (!isDbConfigured()) return;
  try {
    const db = getDb();
    await db.delete(authAttempts).where(eq(authAttempts.ipKey, ipKey));
  } catch {
    // Non-blocking
  }
}
