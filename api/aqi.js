/**
 * Vercel Serverless Function: GET /api/aqi
 * Возвращает актуальные данные о качестве воздуха в Бишкеке с реальных уличных датчиков:
 *   1. WAQI / AQICN (если задана переменная WAQI_TOKEN — станции Посольства США и MoveGreen в Бишкеке)
 *   2. Sensor.Community (реальные уличные датчики PM2.5/PM10 в Бишкеке, обновляются каждые 2–3 мин, без ключа)
 *   3. Open-Meteo Air Quality (резервный источник, если наземные датчики временно недоступны)
 */

const BISHKEK_LAT = 42.8746;
const BISHKEK_LON = 74.5698;
const BISHKEK_BOUNDS = '42.75,74.40,43.00,74.80';
const WAQI_MAX_AGE_MS = 6 * 3600 * 1000;
const SENSOR_COMMUNITY_URL = `https://data.sensor.community/airrohr/v1/filter/area=${BISHKEK_LAT},${BISHKEK_LON},15`;
const OPEN_METEO_URL = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${BISHKEK_LAT}&longitude=${BISHKEK_LON}&current=pm2_5,pm10,us_aqi&timezone=Asia%2FBishkek`;

function medianNumber(sortedNums) {
  if (!sortedNums.length) return 0;
  const mid = Math.floor(sortedNums.length / 2);
  if (sortedNums.length % 2 === 1) return sortedNums[mid];
  return (sortedNums[mid - 1] + sortedNums[mid]) / 2;
}

const EPA_PM25_BREAKPOINTS = [
  [0.0, 9.0, 0, 50],
  [9.1, 35.4, 51, 100],
  [35.5, 55.4, 101, 150],
  [55.5, 125.4, 151, 200],
  [125.5, 225.4, 201, 300],
  [225.5, 325.4, 301, 400],
  [325.5, 500.4, 401, 500]
];

function pm25ToUsAqi(pm25) {
  const c = Math.floor(Math.max(0, Number(pm25) || 0) * 10) / 10;
  for (const [bLo, bHi, iLo, iHi] of EPA_PM25_BREAKPOINTS) {
    if (c <= bHi) {
      return Math.round(((iHi - iLo) / (bHi - bLo)) * (c - bLo) + iLo);
    }
  }
  return 500;
}

function toBishkekIsoTime(dateInput) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return null;
  // Бишкек = UTC+6 без перехода на летнее время
  const shifted = new Date(d.getTime() + 6 * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}` +
    `T${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}`
  );
}

async function fetchJsonWithTimeout(url, timeoutMs = 5500, fetchImpl = fetch) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchImpl(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'AERA-Bishkek-Air/1.0' },
      signal: controller ? controller.signal : undefined
    });
    if (!res || !res.ok) throw new Error(`HTTP ${res ? res.status : 'error'}`);
    return await res.json();
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function fetchFromWaqi(token, fetchImpl = fetch, nowMs = Date.now()) {
  // Используем /v2/map/bounds по Бишкеку, т.к. /feed/bishkek/ указывает на закрытую в 2025 г. станцию Посольства США
  const url = `https://api.waqi.info/v2/map/bounds?latlng=${BISHKEK_BOUNDS}&networks=all&token=${encodeURIComponent(token)}`;
  const data = await fetchJsonWithTimeout(url, 5500, fetchImpl);
  if (!data || data.status !== 'ok' || !Array.isArray(data.data) || data.data.length === 0) {
    throw new Error('WAQI invalid bounds payload');
  }

  const freshStations = [];
  for (const item of data.data) {
    if (!item || item.aqi === '-' || item.aqi === null || item.aqi === undefined) continue;
    const aqi = Number(item.aqi);
    if (!Number.isFinite(aqi) || aqi < 0 || aqi > 500) continue;

    const rawTime = item.station && item.station.time ? item.station.time : null;
    const tsMs = rawTime ? Date.parse(rawTime) : NaN;
    if (!Number.isFinite(tsMs) || nowMs - tsMs > WAQI_MAX_AGE_MS || tsMs - nowMs > 3600 * 1000) {
      continue;
    }

    freshStations.push({
      uid: item.uid,
      name: String((item.station && item.station.name) || '').trim(),
      aqi: Math.round(aqi),
      tsMs
    });
  }

  if (freshStations.length === 0) {
    throw new Error('WAQI no fresh Bishkek stations');
  }

  const sortedByAqi = [...freshStations].sort((a, b) => a.aqi - b.aqi);
  const aqiValues = sortedByAqi.map((s) => s.aqi);
  const medianAqi = Math.round(medianNumber(aqiValues));
  const minStation = sortedByAqi[0];
  const maxStation = sortedByAqi[sortedByAqi.length - 1];
  const newestTs = Math.max(...freshStations.map((s) => s.tsMs));

  return {
    ok: true,
    source: 'WAQI',
    sourceUrl: 'https://aqicn.org/map/bishkek/',
    stationCount: freshStations.length,
    current: {
      us_aqi: medianAqi,
      pm2_5: null,
      pm10: null,
      min_us_aqi: minStation.aqi,
      max_us_aqi: maxStation.aqi,
      max_station: maxStation.name || null,
      time: toBishkekIsoTime(new Date(newestTs))
    }
  };
}

async function fetchFromSensorCommunity(fetchImpl = fetch) {
  const rows = await fetchJsonWithTimeout(SENSOR_COMMUNITY_URL, 6000, fetchImpl);
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('Sensor.Community empty');
  }

  // Дедупликация по ID уличного датчика (берём самый свежий замер)
  const latestBySensor = new Map();
  for (const row of rows) {
    if (!row || !row.sensor || !row.location || Number(row.location.indoor) !== 0) continue;
    const vals = Array.isArray(row.sensordatavalues) ? row.sensordatavalues : [];
    const p2Obj = vals.find((v) => v && v.value_type === 'P2');
    const p1Obj = vals.find((v) => v && v.value_type === 'P1');
    if (!p2Obj) continue;
    const pm25 = Number(p2Obj.value);
    if (!Number.isFinite(pm25) || pm25 < 0 || pm25 > 900) continue;
    const pm10 = p1Obj && Number.isFinite(Number(p1Obj.value)) ? Number(p1Obj.value) : null;
    const tsMs = Date.parse(String(row.timestamp || '').replace(' ', 'T') + 'Z') || 0;
    const prev = latestBySensor.get(row.sensor.id);
    if (!prev || tsMs >= prev.tsMs) {
      latestBySensor.set(row.sensor.id, { pm25, pm10, tsMs });
    }
  }

  const readings = Array.from(latestBySensor.values());
  if (readings.length === 0) {
    throw new Error('Sensor.Community no outdoor PM2.5 stations');
  }

  const pm25List = readings.map((r) => r.pm25).sort((a, b) => a - b);
  const pm10List = readings.map((r) => r.pm10).filter((v) => v !== null).sort((a, b) => a - b);
  const cityPm25 = medianNumber(pm25List);
  const maxPm25 = pm25List[pm25List.length - 1];
  const minPm25 = pm25List[0];
  const cityPm10 = pm10List.length ? medianNumber(pm10List) : null;
  const newestTs = Math.max(...readings.map((r) => r.tsMs).filter(Boolean));

  const cityAqi = pm25ToUsAqi(cityPm25);
  const maxAqi = pm25ToUsAqi(maxPm25);

  return {
    ok: true,
    source: 'Sensor.Community',
    sourceUrl: 'https://maps.sensor.community/#12/42.8746/74.5698',
    stationCount: readings.length,
    current: {
      us_aqi: cityAqi,
      pm2_5: Number(cityPm25.toFixed(1)),
      pm10: cityPm10 !== null ? Number(cityPm10.toFixed(1)) : null,
      min_pm2_5: Number(minPm25.toFixed(1)),
      max_pm2_5: Number(maxPm25.toFixed(1)),
      max_us_aqi: maxAqi,
      time: newestTs ? toBishkekIsoTime(new Date(newestTs)) : toBishkekIsoTime(new Date())
    }
  };
}

async function fetchFromOpenMeteo(fetchImpl = fetch) {
  const data = await fetchJsonWithTimeout(OPEN_METEO_URL, 5500, fetchImpl);
  const cur = data && data.current ? data.current : null;
  if (!cur || !Number.isFinite(Number(cur.us_aqi))) {
    throw new Error('Open-Meteo invalid payload');
  }
  return {
    ok: true,
    source: 'Open-Meteo',
    sourceUrl: 'https://open-meteo.com/',
    stationCount: 0,
    current: {
      us_aqi: Math.round(Number(cur.us_aqi)),
      pm2_5: Number.isFinite(Number(cur.pm2_5)) ? Number(Number(cur.pm2_5).toFixed(1)) : null,
      pm10: Number.isFinite(Number(cur.pm10)) ? Number(Number(cur.pm10).toFixed(1)) : null,
      time: cur.time || toBishkekIsoTime(new Date())
    }
  };
}

async function getBishkekAqi({ waqiToken, fetchImpl = fetch, nowMs = Date.now() } = {}) {
  const token = String(waqiToken !== undefined ? waqiToken : process.env.WAQI_TOKEN || '').trim();
  if (token) {
    try {
      return await fetchFromWaqi(token, fetchImpl, nowMs);
    } catch (_err) {
      // Переходим к уличным датчикам Sensor.Community
    }
  }

  try {
    return await fetchFromSensorCommunity(fetchImpl);
  } catch (_err) {
    // Резерв: Open-Meteo
  }

  return await fetchFromOpenMeteo(fetchImpl);
}

module.exports = async function handler(req, res) {
  const send = (status, data, cacheHeader) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', cacheHeader || 'no-store');
    res.end(JSON.stringify(data));
  };

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return send(405, { ok: false, error: 'Method Not Allowed' });
  }

  try {
    const payload = await getBishkekAqi();
    return send(200, payload, 'public, s-maxage=300, stale-while-revalidate=600');
  } catch (_err) {
    return send(502, { ok: false, error: 'AQI upstream unavailable' });
  }
};

module.exports.pm25ToUsAqi = pm25ToUsAqi;
module.exports.getBishkekAqi = getBishkekAqi;
module.exports.fetchFromSensorCommunity = fetchFromSensorCommunity;
module.exports.toBishkekIsoTime = toBishkekIsoTime;
