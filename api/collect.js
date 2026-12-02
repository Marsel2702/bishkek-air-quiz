/**
 * Vercel Serverless Function: POST /api/collect
 * Лёгкий privacy-friendly сборщик визитов и Core Web Vitals (LCP, CLS, INP).
 * Без cookies, IP и PII. Защита: Origin/Sec-Fetch-Site, фильтр ботов, лимит 4 KB.
 */
const MAX_BODY_BYTES = 4096;
const DB_PERSIST_TIMEOUT_MS = 2000;
const ALLOWED_EVENT_TYPES = new Set(['pageview', 'web_vital', 'cta_click']);
const ALLOWED_DEVICES = new Set(['mobile', 'tablet', 'desktop']);

const BOT_UA_RE =
  /bot|crawler|spider|headless|lighthouse|pagespeed|pingdom|uptime|curl|wget|python-requests|go-http-client|scrapy|bytespider|gptbot|claudebot|ahrefs|semrush|mj12bot|yandex|googlebot|bingbot|facebookexternalhit|whatsapp|telegrambot|slurp|duckduckbot|applebot|postman|insomnia|petalbot|barkrowler/i;

function header(req, name) {
  const value = req.headers ? req.headers[name] : undefined;
  return Array.isArray(value) ? value[0] : value;
}

function isForeignOrigin(req) {
  const secFetchSite = String(header(req, 'sec-fetch-site') || '').toLowerCase();
  if (secFetchSite === 'cross-site') return true;

  const origin = header(req, 'origin');
  if (!origin) return false;
  if (origin === 'null') return true;
  const host = String(header(req, 'x-forwarded-host') || header(req, 'host') || '')
    .split(',')[0]
    .trim();
  if (!host) return true;
  try {
    return new URL(origin).host !== host;
  } catch (_err) {
    return true;
  }
}

function isBotUserAgent(ua) {
  const raw = String(ua || '').trim();
  if (!raw || raw.length < 12) return true;
  return BOT_UA_RE.test(raw);
}

function getBishkekDateIso(now = new Date()) {
  const shifted = new Date(now.getTime() + 6 * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

function sanitizeStr(val, maxLen) {
  if (val === undefined || val === null) return null;
  const s = String(val).replace(/[\u0000-\u001F\u007F]/g, '').trim();
  return s ? s.slice(0, maxLen) : null;
}

function sanitizeMetric(val, min, max) {
  if (val === undefined || val === null || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

function validateCollectPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Invalid payload' };
  }
  const eventType = String(body.event_type || '').trim();
  if (!ALLOWED_EVENT_TYPES.has(eventType)) {
    return { ok: false, error: 'Unsupported event_type' };
  }
  let pathVal = sanitizeStr(body.path, 256) || '/';
  if (!pathVal.startsWith('/')) pathVal = '/' + pathVal;

  const deviceRaw = String(body.device_type || '').trim().toLowerCase();
  const deviceType = ALLOWED_DEVICES.has(deviceRaw) ? deviceRaw : null;

  return {
    ok: true,
    data: {
      event_type: eventType,
      path: pathVal,
      referrer_host: sanitizeStr(body.referrer_host, 128),
      utm_source: sanitizeStr(body.utm_source, 100),
      utm_medium: sanitizeStr(body.utm_medium, 100),
      utm_campaign: sanitizeStr(body.utm_campaign, 150),
      device_type: deviceType,
      lcp_ms: sanitizeMetric(body.lcp_ms, 0, 60000),
      cls: sanitizeMetric(body.cls, 0, 10),
      inp_ms: sanitizeMetric(body.inp_ms, 0, 60000)
    }
  };
}

async function readJsonLimited(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    const rawLen = Buffer.byteLength(JSON.stringify(req.body), 'utf8');
    if (rawLen > MAX_BODY_BYTES) {
      const err = new Error('Payload too large');
      err.code = 'PAYLOAD_TOO_LARGE';
      throw err;
    }
    return req.body;
  }
  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > MAX_BODY_BYTES) {
      const err = new Error('Payload too large');
      err.code = 'PAYLOAD_TOO_LARGE';
      throw err;
    }
    return JSON.parse(req.body || '{}');
  }
  if (Buffer.isBuffer(req.body)) {
    if (req.body.length > MAX_BODY_BYTES) {
      const err = new Error('Payload too large');
      err.code = 'PAYLOAD_TOO_LARGE';
      throw err;
    }
    return JSON.parse(req.body.toString('utf8') || '{}');
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      const err = new Error('Payload too large');
      err.code = 'PAYLOAD_TOO_LARGE';
      throw err;
    }
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

async function persistCollectToNeon(data) {
  const dbUrl = String(process.env.DATABASE_URL || '').trim();
  if (!dbUrl) return { skipped: true };

  const { neon } = require('@neondatabase/serverless');
  const sql = neon(dbUrl);
  const todayIso = getBishkekDateIso();

  await sql`
    INSERT INTO web_events (
      event_date, event_type, path, referrer_host,
      utm_source, utm_medium, utm_campaign, device_type,
      lcp_ms, cls, inp_ms, is_demo
    ) VALUES (
      ${todayIso},
      ${data.event_type},
      ${data.path},
      ${data.referrer_host},
      ${data.utm_source},
      ${data.utm_medium},
      ${data.utm_campaign},
      ${data.device_type},
      ${data.lcp_ms !== null ? Math.round(data.lcp_ms) : null},
      ${data.cls},
      ${data.inp_ms !== null ? Math.round(data.inp_ms) : null},
      false
    )
  `;
  return { ok: true };
}

function persistWithTimeout(data) {
  if (!String(process.env.DATABASE_URL || '').trim()) {
    return Promise.resolve({ skipped: true });
  }
  let timer = null;
  const timeoutPromise = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ ok: false, timeout: true }), DB_PERSIST_TIMEOUT_MS);
  });
  const writePromise = Promise.resolve()
    .then(() => persistCollectToNeon(data))
    .catch((err) => {
      console.error('[collect] Neon persist failed:', err && err.message ? err.message : err);
      return { ok: false };
    })
    .finally(() => {
      if (timer) clearTimeout(timer);
    });
  return Promise.race([writePromise, timeoutPromise]);
}

module.exports = async function handler(req, res) {
  const send = (status, data) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(data === null ? '' : JSON.stringify(data));
  };

  if (req.method !== 'POST') return send(405, { ok: false, error: 'Method Not Allowed' });
  if (isForeignOrigin(req)) return send(403, { ok: false, error: 'Forbidden' });
  if (isBotUserAgent(header(req, 'user-agent'))) {
    res.statusCode = 204;
    res.setHeader('Cache-Control', 'no-store');
    res.end();
    return;
  }

  let body;
  try {
    body = await readJsonLimited(req);
  } catch (err) {
    if (err && err.code === 'PAYLOAD_TOO_LARGE') {
      return send(413, { ok: false, error: 'Payload Too Large' });
    }
    return send(400, { ok: false, error: 'Invalid JSON' });
  }

  const validated = validateCollectPayload(body);
  if (!validated.ok) return send(400, { ok: false, error: validated.error });

  const dbUrl = String(process.env.DATABASE_URL || '').trim();
  if (!dbUrl) {
    return send(200, { ok: true, skipped: true });
  }

  const dbPromise = persistWithTimeout(validated.data);
  if (process.env.VERCEL) {
    try {
      const { waitUntil } = require('@vercel/functions');
      if (typeof waitUntil === 'function') {
        waitUntil(dbPromise);
      }
    } catch (_err) {
      // ignore
    }
    return send(200, { ok: true });
  }

  await dbPromise;
  return send(200, { ok: true });
};

module.exports.isForeignOrigin = isForeignOrigin;
module.exports.isBotUserAgent = isBotUserAgent;
module.exports.validateCollectPayload = validateCollectPayload;
