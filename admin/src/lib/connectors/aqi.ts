import { getDb, isDbConfigured } from "@/db";
import { aqiDaily } from "@/db/schema";
import { getBishkekTodayIso } from "@/lib/analytics/metrics";
import { fetchWithTimeout, type SyncResult } from "./types";

const BISHKEK_LAT = 42.8746;
const BISHKEK_LON = 74.5698;
const BISHKEK_BOUNDS = "42.75,74.40,43.00,74.80";

const EPA_BREAKPOINTS: Array<[number, number, number, number]> = [
  [0.0, 9.0, 0, 50],
  [9.1, 35.4, 51, 100],
  [35.5, 55.4, 101, 150],
  [55.5, 125.4, 151, 200],
  [125.5, 225.4, 201, 300],
  [225.5, 325.4, 301, 400],
  [325.5, 500.4, 401, 500],
];

function pm25ToAqi(pm25: number): number {
  const c = Math.floor(Math.max(0, pm25) * 10) / 10;
  for (const [bLo, bHi, iLo, iHi] of EPA_BREAKPOINTS) {
    if (c <= bHi) return Math.round(((iHi - iLo) / (bHi - bLo)) * (c - bLo) + iLo);
  }
  return 500;
}

function median(nums: number[]): number {
  if (!nums.length) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

async function fetchBishkekAqiSnapshot(): Promise<{
  usAqiMedian: number;
  usAqiMax: number | null;
  pm25Median: number | null;
  source: string;
}> {
  const waqiToken = String(process.env.WAQI_TOKEN || "").trim();
  if (waqiToken) {
    try {
      const res = await fetchWithTimeout(
        `https://api.waqi.info/v2/map/bounds?latlng=${BISHKEK_BOUNDS}&networks=all&token=${encodeURIComponent(waqiToken)}`,
        {},
        7000,
      );
      const data = (await res.json()) as {
        status?: string;
        data?: Array<{ aqi?: string | number; station?: { time?: string } }>;
      };
      if (res.ok && data.status === "ok" && Array.isArray(data.data)) {
        const now = Date.now();
        const vals = data.data
          .filter((item) => {
            const aqi = Number(item.aqi);
            const ts = item.station?.time ? Date.parse(item.station.time) : NaN;
            return Number.isFinite(aqi) && aqi >= 0 && aqi <= 500 && Number.isFinite(ts) && now - ts <= 6 * 3600_000;
          })
          .map((item) => Math.round(Number(item.aqi)));
        if (vals.length > 0) {
          return {
            usAqiMedian: Math.round(median(vals)),
            usAqiMax: Math.max(...vals),
            pm25Median: null,
            source: "WAQI",
          };
        }
      }
    } catch {
      // Fallback to Sensor.Community
    }
  }

  try {
    const res = await fetchWithTimeout(
      `https://data.sensor.community/airrohr/v1/filter/area=${BISHKEK_LAT},${BISHKEK_LON},15`,
      {},
      8000,
    );
    const rows = (await res.json()) as Array<{
      sensor?: { id?: number };
      location?: { indoor?: number };
      sensordatavalues?: Array<{ value_type?: string; value?: string | number }>;
    }>;
    if (res.ok && Array.isArray(rows) && rows.length > 0) {
      const byId = new Map<number, number>();
      for (const r of rows) {
        if (!r.sensor?.id || Number(r.location?.indoor) !== 0) continue;
        const p2 = r.sensordatavalues?.find((v) => v.value_type === "P2");
        const val = Number(p2?.value);
        if (Number.isFinite(val) && val >= 0 && val <= 900) {
          byId.set(r.sensor.id, val);
        }
      }
      const pmVals = Array.from(byId.values());
      if (pmVals.length > 0) {
        const med = median(pmVals);
        const maxPm = Math.max(...pmVals);
        return {
          usAqiMedian: pm25ToAqi(med),
          usAqiMax: pm25ToAqi(maxPm),
          pm25Median: Number(med.toFixed(1)),
          source: "Sensor.Community",
        };
      }
    }
  } catch {
    // Fallback to Open-Meteo
  }

  const omRes = await fetchWithTimeout(
    `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${BISHKEK_LAT}&longitude=${BISHKEK_LON}&current=pm2_5,us_aqi&timezone=Asia%2FBishkek`,
    {},
    8000,
  );
  const om = (await omRes.json()) as { current?: { us_aqi?: number; pm2_5?: number } };
  if (!omRes.ok || !om.current || !Number.isFinite(Number(om.current.us_aqi))) {
    throw new Error("AQI upstream unavailable");
  }
  return {
    usAqiMedian: Math.round(Number(om.current.us_aqi)),
    usAqiMax: null,
    pm25Median: Number.isFinite(Number(om.current.pm2_5)) ? Number(Number(om.current.pm2_5).toFixed(1)) : null,
    source: "Open-Meteo",
  };
}

export async function syncAqi(): Promise<SyncResult> {
  const started = Date.now();
  if (!isDbConfigured()) {
    return {
      platform: "aqi",
      status: "skipped",
      rowsUpserted: 0,
      durationMs: Date.now() - started,
      message: "DATABASE_URL не настроен",
    };
  }

  try {
    const snap = await fetchBishkekAqiSnapshot();
    const today = getBishkekTodayIso();
    const db = getDb();

    await db
      .insert(aqiDaily)
      .values({
        metricDate: today,
        usAqiMedian: snap.usAqiMedian,
        usAqiMax: snap.usAqiMax,
        pm25Median: snap.pm25Median !== null ? snap.pm25Median.toFixed(2) : null,
        source: snap.source,
        isDemo: false,
      })
      .onConflictDoUpdate({
        target: [aqiDaily.metricDate, aqiDaily.isDemo],
        set: {
          usAqiMedian: snap.usAqiMedian,
          usAqiMax: snap.usAqiMax,
          pm25Median: snap.pm25Median !== null ? snap.pm25Median.toFixed(2) : null,
          source: snap.source,
        },
      });

    return {
      platform: "aqi",
      status: "ok",
      rowsUpserted: 1,
      durationMs: Date.now() - started,
      message: `AQI Бишкек: ${snap.usAqiMedian} (${snap.source})`,
    };
  } catch (err) {
    return {
      platform: "aqi",
      status: "error",
      rowsUpserted: 0,
      durationMs: Date.now() - started,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
