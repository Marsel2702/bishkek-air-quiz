/**
 * Vercel Serverless Function: POST /api/order
 * Пересылает заказ в Telegram, не раскрывая токен бота в браузере.
 * Переменные окружения (Vercel → Settings → Environment Variables):
 *   TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID
 *
 * Совместимо со всеми вариантами сайта: принимает { text, phone, ... }.
 * Защита: только теги <b>/<i>/<u>/<s>/<code> (ссылки и прочий HTML экранируются),
 * скрытое поле-ловушка для ботов (company/website), запросы с чужих сайтов отклоняются,
 * при ошибке разметки сообщение отправляется повторно обычным текстом — заказ не теряется.
 */
const crypto = require('node:crypto');

const MAX_TEXT = 3500;
const MAX_BODY_BYTES = 32 * 1024;
const DB_PERSIST_TIMEOUT_MS = 2500;
const META_CAPI_TIMEOUT_MS = 2500;
const DEFAULT_META_PIXEL_ID = '1691984986055576';
const DEFAULT_USD_RATE_KGS = 87.45;
const ALLOWED_TAG = /^<\/?(b|i|u|s|code)>$/i;
const TOKEN_RE = /<\/?[a-zA-Z][^<>]*>|<|>|&(?:lt|gt|amp|quot|#\d{1,7}|#x[0-9a-fA-F]{1,6});|&/g;

function sha256Normalized(value) {
  const s = String(value || '').trim().toLowerCase();
  if (!s) return null;
  return crypto.createHash('sha256').update(s).digest('hex');
}

function normalizePhoneForMeta(phone) {
  let digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 10 && digits.startsWith('0')) {
    digits = '996' + digits.slice(1);
  } else if (digits.length === 9) {
    digits = '996' + digits;
  }
  return digits.length >= 9 && digits.length <= 15 ? digits : null;
}

function convertKgsToUsd(kgsAmount, rate = DEFAULT_USD_RATE_KGS) {
  const kgs = Math.max(0, Number(kgsAmount) || 0);
  const safeRate = Number(rate) > 0 ? Number(rate) : DEFAULT_USD_RATE_KGS;
  return Number((kgs / safeRate).toFixed(2));
}

function buildMetaCapiEvent(req, body, { isWhatsAppClick }) {
  if (isWhatsAppClick && String(body.placement || '') === 'order_success') {
    return null;
  }
  const utm = body.utm && typeof body.utm === 'object' ? body.utm : {};
  const eventName = isWhatsAppClick ? 'Contact' : 'Lead';
  const eventTime = Math.floor(Date.now() / 1000);
  const eventId = String(body.meta_event_id || '').trim().slice(0, 128) || undefined;

  const rawForwarded = String(header(req, 'x-forwarded-for') || header(req, 'x-real-ip') || '').trim();
  const clientIp = rawForwarded ? rawForwarded.split(',')[0].trim() : '';
  const clientUa = String(header(req, 'user-agent') || '').trim();
  const sourceUrl = String(body.event_source_url || header(req, 'referer') || 'https://aera-kg.vercel.app/').trim().slice(0, 1000);

  const userData = {};
  if (clientIp) userData.client_ip_address = clientIp;
  if (clientUa) userData.client_user_agent = clientUa;

  const fbp = String(body.meta_fbp || '').trim();
  if (fbp.startsWith('fb.')) userData.fbp = fbp.slice(0, 200);

  let fbc = String(body.meta_fbc || '').trim();
  if (!fbc && typeof utm.fbclid === 'string' && utm.fbclid.trim()) {
    fbc = `fb.1.${Date.now()}.${utm.fbclid.trim()}`;
  }
  if (fbc.startsWith('fb.')) userData.fbc = fbc.slice(0, 300);

  const normPhone = normalizePhoneForMeta(body.phone);
  if (normPhone) userData.ph = [sha256Normalized(normPhone)];

  const rawName = String(body.customer_name || '').trim();
  if (rawName && rawName.toLowerCase() !== 'клиент') {
    const firstName = rawName.split(/\s+/)[0];
    const fnHash = sha256Normalized(firstName);
    if (fnHash) userData.fn = [fnHash];
  }
  userData.ct = [sha256Normalized('bishkek')];
  userData.country = [sha256Normalized('kg')];

  const customData = {};
  if (isWhatsAppClick) {
    customData.content_name = 'whatsapp';
    customData.content_category = String(body.placement || 'main').slice(0, 80);
  } else {
    const quotedAmount = Number(body.total_amount ?? body.totalAmount) || 0;
    customData.currency = 'USD';
    customData.value = convertKgsToUsd(quotedAmount);
    if (quotedAmount > 0) customData.kgs_value = quotedAmount;
    const modelName = String(body.model || body.modelName || '').trim().slice(0, 120);
    if (modelName) customData.content_name = modelName;
    const packageName = String(body.package || body.packageName || '').trim().slice(0, 80);
    if (packageName) customData.content_category = packageName;
  }

  const event = {
    event_name: eventName,
    event_time: eventTime,
    action_source: 'website',
    event_source_url: sourceUrl,
    user_data: userData,
    custom_data: customData
  };
  if (eventId) event.event_id = eventId;
  return event;
}

async function sendMetaCapiEvent(req, body, meta) {
  const accessToken = String(process.env.META_CAPI_ACCESS_TOKEN || '').trim();
  if (!accessToken) return { skipped: true };
  const pixelId = String(process.env.META_PIXEL_ID || DEFAULT_META_PIXEL_ID).trim();
  if (!pixelId) return { skipped: true };

  const event = buildMetaCapiEvent(req, body, meta);
  if (!event) return { skipped: true };

  const payload = { data: [event] };
  const testCode = String(process.env.META_CAPI_TEST_EVENT_CODE || '').trim();
  if (testCode) payload.test_event_code = testCode;

  const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(pixelId)}/events?access_token=${encodeURIComponent(accessToken)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  return { ok: Boolean(res && res.ok), status: res ? res.status : 0 };
}

function sendMetaCapiWithTimeout(req, body, meta) {
  if (!String(process.env.META_CAPI_ACCESS_TOKEN || '').trim()) {
    return Promise.resolve({ skipped: true });
  }
  let timer = null;
  const timeoutPromise = new Promise((resolve) => {
    timer = setTimeout(() => {
      console.error('[order] Meta CAPI timed out after', META_CAPI_TIMEOUT_MS, 'ms');
      resolve({ ok: false, timeout: true });
    }, META_CAPI_TIMEOUT_MS);
  });
  const sendPromise = Promise.resolve()
    .then(() => sendMetaCapiEvent(req, body, meta))
    .catch((err) => {
      console.error('[order] Meta CAPI failed:', err && err.message ? err.message : err);
      return { ok: false };
    })
    .finally(() => {
      if (timer) clearTimeout(timer);
    });
  return Promise.race([sendPromise, timeoutPromise]);
}

function getBishkekDateIso(now = new Date()) {
  const shifted = new Date(now.getTime() + 6 * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

function deriveSourceChannel(utm = {}) {
  if (!utm || typeof utm !== 'object') return 'direct';
  const src = String(utm.utm_source || '').trim().toLowerCase();
  const med = String(utm.utm_medium || '').trim().toLowerCase();
  if (utm.fbclid || src === 'meta' || src === 'meta_ads' || src === 'fb' || src === 'ig_ads' || (src === 'ig' && med === 'paid')) {
    return 'meta_ads';
  }
  if (src === 'ig' || src === 'instagram' || src === 'ig_dm' || src === 'reels') {
    return 'instagram_organic';
  }
  if (src === 'lalafo') return 'lalafo';
  if (src === 'whatsapp' || src === 'wa') return 'whatsapp';
  if (src === 'blogger' || src === 'influencer' || med === 'influencer') return 'blogger';
  if (src === 'referral' || med === 'referral') return 'referral';
  if (utm.gclid || src === 'google' || med === 'organic') return 'google_seo';
  if (src) return src.slice(0, 64);
  return 'direct';
}

function inferSku(modelName = '', packageName = '') {
  const m = String(modelName || '').toLowerCase();
  const p = String(packageName || '').toLowerCase();
  const isPlus = p.includes('плюс') || p.includes('plus');
  if (m.includes('compact') || m.includes('6614')) return 'AR-6614';
  if (m.includes('pro') || m.includes('669')) return isPlus ? 'AR-669-PLUS' : 'AR-669';
  if (m.includes('sense') || m.includes('6662')) return isPlus ? 'AR-6662-PLUS' : 'AR-6662';
  if (m.includes('фильтр') || m.includes('картридж') || m.includes('filter')) return 'FILTER-AR6662';
  return null;
}

async function persistOrderToNeon(body, { isWhatsAppClick }) {
  const dbUrl = String(process.env.DATABASE_URL || '').trim();
  if (!dbUrl) return { skipped: true };

  const { neon } = require('@neondatabase/serverless');
  const sql = neon(dbUrl);
  const utm = body.utm && typeof body.utm === 'object' ? body.utm : {};
  const todayIso = getBishkekDateIso();

  if (isWhatsAppClick) {
    const placement = String(body.placement || 'main').slice(0, 120);
    await sql`
      INSERT INTO web_events (
        event_date, event_type, path, utm_source, utm_medium, utm_campaign, device_type, is_demo
      ) VALUES (
        ${todayIso}, 'whatsapp_click', ${'/' + placement},
        ${utm.utm_source ? String(utm.utm_source).slice(0, 100) : null},
        ${utm.utm_medium ? String(utm.utm_medium).slice(0, 100) : null},
        ${utm.utm_campaign ? String(utm.utm_campaign).slice(0, 150) : null},
        null, false
      )
    `;
    return { ok: true, kind: 'web_event' };
  }

  const modelName = String(body.model || body.modelName || '').trim().slice(0, 120) || null;
  const packageName = String(body.package || body.packageName || '').trim().slice(0, 80) || null;
  const sku = inferSku(modelName, packageName);
  const quotedAmount = Number(body.total_amount ?? body.totalAmount);
  const safeAmount = Number.isFinite(quotedAmount) && quotedAmount >= 0 ? quotedAmount : null;
  const sourceChannel = deriveSourceChannel(utm);

  await sql`
    INSERT INTO leads (
      lead_date, source_channel, form_source, customer_name, phone, district,
      sku, model_name, package_name, quoted_amount_kgs, payment_method,
      utm_source, utm_medium, utm_campaign, utm_content, utm_term, status, is_demo
    ) VALUES (
      ${todayIso},
      ${sourceChannel},
      ${body.source ? String(body.source).slice(0, 100) : 'Сайт'},
      ${body.customer_name ? String(body.customer_name).slice(0, 120) : null},
      ${body.phone ? String(body.phone).slice(0, 40) : null},
      ${body.district ? String(body.district).slice(0, 120) : null},
      ${sku},
      ${modelName},
      ${packageName},
      ${safeAmount},
      ${body.payment_method ? String(body.payment_method).slice(0, 60) : null},
      ${utm.utm_source ? String(utm.utm_source).slice(0, 100) : null},
      ${utm.utm_medium ? String(utm.utm_medium).slice(0, 100) : null},
      ${utm.utm_campaign ? String(utm.utm_campaign).slice(0, 150) : null},
      ${utm.utm_content ? String(utm.utm_content).slice(0, 150) : null},
      ${utm.utm_term ? String(utm.utm_term).slice(0, 150) : null},
      'new',
      false
    )
  `;
  return { ok: true, kind: 'lead' };
}

function persistWithTimeout(body, meta) {
  if (!String(process.env.DATABASE_URL || '').trim()) {
    return Promise.resolve({ skipped: true });
  }
  let timer = null;
  const timeoutPromise = new Promise((resolve) => {
    timer = setTimeout(() => {
      console.error('[order] Neon persist timed out after', DB_PERSIST_TIMEOUT_MS, 'ms');
      resolve({ ok: false, timeout: true });
    }, DB_PERSIST_TIMEOUT_MS);
  });
  const writePromise = Promise.resolve()
    .then(() => persistOrderToNeon(body, meta))
    .catch((err) => {
      console.error('[order] Neon persist failed:', err && err.message ? err.message : err);
      return { ok: false };
    })
    .finally(() => {
      if (timer) clearTimeout(timer);
    });
  return Promise.race([writePromise, timeoutPromise]);
}

function escapeHtml(str) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Оставляет только безопасные теги Telegram, всё остальное экранирует */
function sanitizeTelegramHtml(input) {
  const text = String(input || '');
  let out = '';
  let last = 0;
  let match;
  TOKEN_RE.lastIndex = 0;
  while ((match = TOKEN_RE.exec(text))) {
    const token = match[0];
    out += text.slice(last, match.index);
    if (token === '<') out += '&lt;';
    else if (token === '>') out += '&gt;';
    else if (token === '&') out += '&amp;';
    else if (token.startsWith('<')) out += ALLOWED_TAG.test(token) ? token.toLowerCase() : escapeHtml(token);
    else out += token; // корректная HTML-сущность
    last = match.index + token.length;
  }
  return out + text.slice(last);
}

/** Тот же текст без разметки — запасной вариант, если Telegram не принял HTML */
function toPlainText(html) {
  return String(html || '')
    .replace(/<\/?(b|i|u|s|code)>/gi, '')
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
}

function header(req, name) {
  const value = req.headers ? req.headers[name] : undefined;
  return Array.isArray(value) ? value[0] : value;
}

/** Запрос отправлен скриптом с другого сайта (браузер всегда ставит Origin у POST) */
function isForeignOrigin(req) {
  const origin = header(req, 'origin');
  if (!origin) return false;
  if (origin === 'null') return true;
  const host = String(header(req, 'x-forwarded-host') || header(req, 'host') || '')
    .split(',')[0]
    .trim();
  try {
    return new URL(origin).host !== host;
  } catch (_err) {
    return true;
  }
}

async function readJson(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  if (Buffer.isBuffer(req.body)) return JSON.parse(req.body.toString('utf8') || '{}');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error('Body too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

async function sendToTelegram(token, chatId, text, parseMode) {
  const payload = { chat_id: chatId, text, disable_web_page_preview: true };
  if (parseMode) payload.parse_mode = parseMode;
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  return res;
}

module.exports = async function handler(req, res) {
  const send = (status, data) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(data));
  };

  if (req.method !== 'POST') return send(405, { ok: false, error: 'Method Not Allowed' });
  if (isForeignOrigin(req)) return send(403, { ok: false, error: 'Forbidden' });

  let body;
  try {
    body = await readJson(req);
  } catch (_err) {
    return send(400, { ok: false, error: 'Invalid JSON' });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return send(400, { ok: false, error: 'Invalid order' });
  }

  // Ловушка для ботов: человек скрытое поле не видит и не заполняет
  if (String(body.company || body.website || '').trim()) return send(200, { ok: true });

  const rawText = String(body.text || '').slice(0, MAX_TEXT);
  const isWhatsAppClick = body.event_type === 'whatsapp_click';
  const phoneDigits = String(body.phone || '').replace(/\D/g, '');
  if (!rawText.trim() || (!isWhatsAppClick && (phoneDigits.length < 9 || phoneDigits.length > 15))) {
    return send(400, { ok: false, error: 'Invalid order' });
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    // Резерв: заявка остаётся в логах функции (Vercel → Logs), чтобы её можно было найти вручную
    console.error('[order] Telegram is not configured. Lead:', toPlainText(sanitizeTelegramHtml(rawText)));
    return send(500, { ok: false, error: 'Telegram is not configured' });
  }

  const html = sanitizeTelegramHtml(rawText);
  const dbPromise = persistWithTimeout(body, { isWhatsAppClick });
  const capiPromise = sendMetaCapiWithTimeout(req, body, { isWhatsAppClick });
  const bgPromise = Promise.allSettled([dbPromise, capiPromise]);

  if (process.env.VERCEL) {
    try {
      const { waitUntil } = require('@vercel/functions');
      if (typeof waitUntil === 'function') {
        waitUntil(bgPromise);
      }
    } catch (_err) {
      // Fallback: завершится через Promise.allSettled ниже
    }
  }

  try {
    let tgRes = await sendToTelegram(token, chatId, html, 'HTML');
    if (tgRes.status === 400) {
      // Telegram не разобрал разметку (например, обрезанный тег) — отправляем обычным текстом
      tgRes = await sendToTelegram(token, chatId, toPlainText(html), null);
    }
    if (!tgRes.ok) {
      console.error('[order] Telegram responded', tgRes.status, 'Lead:', toPlainText(html));
    }
    if (!process.env.VERCEL) {
      await bgPromise;
    }
    return send(tgRes.ok ? 200 : 502, { ok: tgRes.ok });
  } catch (_err) {
    console.error('[order] Telegram request failed. Lead:', toPlainText(html));
    if (!process.env.VERCEL) {
      await bgPromise;
    }
    return send(502, { ok: false });
  }
};

module.exports.sanitizeTelegramHtml = sanitizeTelegramHtml;
module.exports.toPlainText = toPlainText;
module.exports.isForeignOrigin = isForeignOrigin;
module.exports.deriveSourceChannel = deriveSourceChannel;
module.exports.inferSku = inferSku;
module.exports.convertKgsToUsd = convertKgsToUsd;
module.exports.buildMetaCapiEvent = buildMetaCapiEvent;
