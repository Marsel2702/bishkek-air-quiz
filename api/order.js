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
const MAX_TEXT = 3500;
const MAX_BODY_BYTES = 32 * 1024;
const ALLOWED_TAG = /^<\/?(b|i|u|s|code)>$/i;
const TOKEN_RE = /<\/?[a-zA-Z][^<>]*>|<|>|&(?:lt|gt|amp|quot|#\d{1,7}|#x[0-9a-fA-F]{1,6});|&/g;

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
  try {
    let tgRes = await sendToTelegram(token, chatId, html, 'HTML');
    if (tgRes.status === 400) {
      // Telegram не разобрал разметку (например, обрезанный тег) — отправляем обычным текстом
      tgRes = await sendToTelegram(token, chatId, toPlainText(html), null);
    }
    if (!tgRes.ok) {
      console.error('[order] Telegram responded', tgRes.status, 'Lead:', toPlainText(html));
    }
    return send(tgRes.ok ? 200 : 502, { ok: tgRes.ok });
  } catch (_err) {
    console.error('[order] Telegram request failed. Lead:', toPlainText(html));
    return send(502, { ok: false });
  }
};

module.exports.sanitizeTelegramHtml = sanitizeTelegramHtml;
module.exports.toPlainText = toPlainText;
module.exports.isForeignOrigin = isForeignOrigin;
