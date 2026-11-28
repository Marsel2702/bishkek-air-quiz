/**
 * Тесты варианта C и серверной функции /api/order.
 * Запуск: npm run test:c
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');

const vc = require('../variant-c/app.js');
const orderHandler = require('../api/order.js');
const siteConfig = require('../siteConfig.js');

const NB = ' ';
const ROOT = path.join(__dirname, '..');
// Бишкек = UTC+6: 14:05 в Бишкеке = 08:05 UTC
const atBishkek = (hour, minute = 0) => new Date(Date.UTC(2026, 10, 27, hour - 6, minute));

test('вариант C: те же правила дизайна, что у варианта B, и без лишних блоков', () => {
  const html = fs.readFileSync(path.join(ROOT, 'variant-c/index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'variant-c/styles.css'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'variant-c/app.js'), 'utf8');
  const all = html + '\n' + css;

  const forbidden = [/#FBF9F6/i, /#F5F3F0/i, /backdrop-filter/, /@keyframes/, /gradient\(/, /border-left/i, /•/, /→/, /тих/i, /реальн/i];
  for (const pat of forbidden) assert.equal(pat.test(all), false, `В variant-c не должно быть ${pat}`);
  assert.equal(/\d+%/.test(html), false, 'в тексте страницы нет цифр с %');
  for (const pat of [/тих/i, /реальн/i, /→/, /•/]) assert.equal(pat.test(js), false, `В app.js не должно быть ${pat}`);

  // Пустых обещаний и лишних блоков нет
  for (const pat of [/за 5 минут/i, /осталось \d/i, /хит продаж/i, /99[.,]9/, /отзыв/i, /привезём сегодня/i]) {
    assert.equal(pat.test(html + js), false, `Не должно быть ${pat}`);
  }

  assert.match(html, /noindex/);
  assert.match(html, /Golos\+Text/);
  assert.match(html, /fetchpriority="high"/);
  assert.equal((html.match(/closedby="any"/g) || []).length, 2);
  assert.equal((html.match(/<section /g) || []).length, 4, 'четыре секции: первый экран, модели, доставка, вопросы');
  assert.match(html, /\/variant-c\/app\.js/, 'абсолютные пути, чтобы /variant-c без слэша не ломался');
});

test('телефон: обычный набор и формат +996 (XXX) XX-XX-XX', () => {
  let value = '+996 (';
  for (const ch of '555123456') value = vc.nextPhoneValue(value, value + ch, false);
  assert.equal(value, '+996 (555) 12-34-56');
  assert.equal(vc.isValidPhone(value), true);
  assert.equal(vc.nextPhoneValue(value, value + '7', false), '+996 (555) 12-34-56', 'десятая цифра игнорируется');
});

test('телефон: вставка с кодом страны в поле с подставленным «+996 (»', () => {
  assert.equal(vc.nextPhoneValue('+996 (', '+996 (+996 700 123 456', false), '+996 (700) 12-34-56');
  assert.equal(vc.formatPhone('996700123456'), '+996 (700) 12-34-56');
  assert.equal(vc.formatPhone('0555 12 34 56'), '+996 (555) 12-34-56');
});

test('телефон: иностранные и слишком длинные номера не проходят и не искажаются', () => {
  assert.equal(vc.isValidPhone('+7 (777) 123-45-67'), false);
  assert.equal(vc.phoneStatus('+7 (777) 123-45-67').state, 'error');
  assert.equal(vc.nextPhoneValue('', '+7 777 123 45 67', false), '+7 777 123 45 67');
  assert.equal(vc.isValidPhone('8 555 123 456'), false);
  assert.equal(vc.phoneStatus('8 555 123 456').state, 'error');
  assert.equal(vc.phoneStatus('+996 (555) 12-34', { strict: true }).state, 'error');
  assert.equal(vc.phoneStatus('+996 (555) 12-34').state, 'typing');
});

test('телефон: Backspace по разделителю, «0» после префикса, оператор', () => {
  assert.equal(vc.nextPhoneValue('+996 (555) 12-34', '+996 (555) 1234', true), '+996 (555) 12-3');
  assert.equal(vc.nextPhoneValue('+996 (', '+996 ', true), '');
  assert.equal(vc.nextPhoneValue('+996 (', '+996 (0', false), '+996 (');
  assert.deepEqual(vc.phoneStatus('+996 (700) 12-34-56'), { state: 'ok', text: 'O!' });
  assert.equal(vc.phoneStatus('+996 (123) 12-34-56').state, 'warn');
});

test('цены и комплекты берутся из siteConfig', () => {
  assert.deepEqual(vc.priceRange(), { min: 3990, max: 7990 });
  assert.equal(vc.computeOrder({ modelId: 'compact', packageId: 'plus' }).total, 3990);
  assert.equal(vc.computeOrder({ modelId: 'sense', packageId: 'base' }).total, 5490);
  assert.equal(vc.computeOrder({ modelId: 'sense', packageId: 'plus' }).total, 6180);
  assert.equal(vc.computeOrder({ modelId: 'prox', packageId: 'plus' }).total, 8780);
  assert.equal(vc.computeOrder({ modelId: 'unknown' }).model.id, 'sense');
  assert.equal(vc.formatPrice(6180), `6${NB}180${NB}сом`);
});

test('UTM и метки рекламы сохраняются на сессию', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
  const first = vc.readAttribution('?utm_source=ig&utm_campaign=winter&fbclid=abc&x=1', storage);
  assert.deepEqual(first, { utm_source: 'ig', utm_campaign: 'winter', fbclid: 'abc' });
  assert.deepEqual(vc.readAttribution('', storage), first);
});

function sampleLead(overrides = {}) {
  return {
    id: 'C2711-1234',
    phone: '+996 (555) 12-34-56',
    name: '<script>alert(1)</script> Айгерим',
    order: vc.computeOrder({ modelId: 'prox', packageId: 'plus' }),
    attribution: { utm_source: 'ig<b>' },
    source: 'model-card',
    date: atBishkek(14, 5),
    ...overrides
  };
}

test('сообщение в Telegram: экранирование и данные заказа', () => {
  const text = vc.buildLeadMessage(sampleLead());
  assert.match(text, /Заказ с сайта, вариант C/);
  assert.match(text, /AERA Pro X \(AR-669\), комплект с запасным фильтром/);
  assert.match(text, new RegExp(`8${NB}780${NB}сом`));
  assert.match(text, /&lt;script&gt;alert\(1\)&lt;\/script&gt; Айгерим/);
  assert.match(text, /utm_source=ig&lt;b&gt;/);
  assert.match(text, /27\.11 14:05/);
  assert.doesNotMatch(text, /<script>/);
});

test('текст и ссылка WhatsApp', () => {
  const text = vc.buildWhatsAppText(sampleLead({ name: 'Айгерим' }));
  assert.match(text, /^Здравствуйте! Хочу заказать AERA Pro X, комплект с запасным фильтром, 8/);
  assert.match(text, /Заказ №C2711-1234\.$/);
  const url = vc.buildWhatsAppUrl(text);
  assert.ok(url.startsWith(`https://wa.me/${siteConfig.contacts.whatsappNumber}?text=`));
  assert.equal(decodeURIComponent(url.split('?text=')[1]), text);
  assert.equal(vc.generateOrderId(atBishkek(14), () => 0.5), 'C2711-5500');
});

function fakeFetch(responses) {
  const calls = [];
  const fn = async (url, opts) => {
    calls.push({ url, opts });
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return { ok: next >= 200 && next < 300, status: next };
  };
  fn.calls = calls;
  return fn;
}

test('отправка: успех, повтор при 5xx и обрыве, без повтора при 4xx', async () => {
  const ok = fakeFetch([200]);
  assert.deepEqual(await vc.sendLead(sampleLead(), { fetchImpl: ok, retryDelayMs: 1 }), { ok: true, status: 200, attempts: 1 });
  const body = JSON.parse(ok.calls[0].opts.body);
  assert.equal(ok.calls[0].url, '/api/order');
  assert.equal(body.total_amount, 8780);
  assert.equal(body.variant, 'C');

  const retried = fakeFetch([502, 200]);
  assert.equal((await vc.sendLead(sampleLead(), { fetchImpl: retried, retryDelayMs: 1 })).ok, true);
  assert.equal(retried.calls.length, 2);

  const failed = fakeFetch([new Error('offline'), 500]);
  assert.deepEqual(await vc.sendLead(sampleLead(), { fetchImpl: failed, retryDelayMs: 1 }), { ok: false, status: 500, attempts: 2 });

  const bad = fakeFetch([400]);
  assert.equal((await vc.sendLead(sampleLead(), { fetchImpl: bad, retryDelayMs: 1 })).ok, false);
  assert.equal(bad.calls.length, 1);
});

// --------------------------- /api/order ---------------------------

function makeReq({ method = 'POST', body, headers = {} } = {}) {
  const raw = body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body);
  const req = Readable.from([Buffer.from(raw)]);
  req.method = method;
  req.headers = { host: 'localhost:3000', ...headers };
  return req;
}

function makeRes() {
  const res = { statusCode: 0, headers: {}, body: '' };
  res.setHeader = (k, v) => {
    res.headers[k.toLowerCase()] = v;
  };
  res.end = (data) => {
    res.body = data;
  };
  res.json = () => JSON.parse(res.body);
  return res;
}

async function withTelegram(responses, fn) {
  const prev = { token: process.env.TELEGRAM_BOT_TOKEN, chat: process.env.TELEGRAM_CHAT_ID, fetch: globalThis.fetch };
  const calls = [];
  process.env.TELEGRAM_BOT_TOKEN = 'test-token';
  process.env.TELEGRAM_CHAT_ID = '42';
  globalThis.fetch = async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    const status = responses.shift() ?? 200;
    return { ok: status === 200, status };
  };
  const errors = console.error;
  console.error = () => {};
  try {
    await fn(calls);
  } finally {
    console.error = errors;
    globalThis.fetch = prev.fetch;
    if (prev.token === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = prev.token;
    if (prev.chat === undefined) delete process.env.TELEGRAM_CHAT_ID;
    else process.env.TELEGRAM_CHAT_ID = prev.chat;
  }
}

test('api/order: метод, чужой сайт, пустое и неверное тело', async () => {
  let res = makeRes();
  await orderHandler(makeReq({ method: 'GET' }), res);
  assert.equal(res.statusCode, 405);

  res = makeRes();
  await orderHandler(makeReq({ body: { text: 'x', phone: '+996555123456' }, headers: { origin: 'https://evil.example' } }), res);
  assert.equal(res.statusCode, 403);

  res = makeRes();
  await orderHandler(makeReq({ body: 'null' }), res);
  assert.equal(res.statusCode, 400, 'тело null не должно ронять сервер');

  res = makeRes();
  await orderHandler(makeReq({ body: '{oops' }), res);
  assert.equal(res.statusCode, 400);

  res = makeRes();
  await orderHandler(makeReq({ body: { text: 'Заказ', phone: '123' } }), res);
  assert.equal(res.statusCode, 400);
});

test('api/order: ловушка для ботов отвечает «ок» и ничего не шлёт в Telegram', async () => {
  await withTelegram([], async (calls) => {
    const res = makeRes();
    await orderHandler(makeReq({ body: { text: 'спам', phone: '+996555123456', company: 'bot' } }), res);
    assert.equal(res.statusCode, 200);
    assert.equal(calls.length, 0);
  });
});

test('api/order: заказ старого варианта B доходит без изменений разметки', async () => {
  const text = '🏔 <b>Новый заказ AERA Bishkek!</b>\n👤 <b>Имя:</b> Тимур &amp; Ко &#39;Т&#39;';
  await withTelegram([200], async (calls) => {
    const res = makeRes();
    await orderHandler(
      makeReq({ body: { text, phone: '+996 (555) 12-34-56' }, headers: { origin: 'http://localhost:3000' } }),
      res
    );
    assert.equal(res.statusCode, 200);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].body.text, text);
    assert.equal(calls[0].body.parse_mode, 'HTML');
  });
});

test('api/order: ссылки и чужой HTML экранируются', () => {
  const dirty = '<b>Заказ</b> <a href="https://phish">Оплатите</a> 5 < 6 & AT&T';
  assert.equal(
    orderHandler.sanitizeTelegramHtml(dirty),
    '<b>Заказ</b> &lt;a href="https://phish"&gt;Оплатите&lt;/a&gt; 5 &lt; 6 &amp; AT&amp;T'
  );
  assert.equal(orderHandler.toPlainText('<b>Имя:</b> A &amp; B &lt;3 &#39;x&#39;'), "Имя: A & B <3 'x'");
});

test('api/order: если Telegram не принял HTML, заказ уходит обычным текстом', async () => {
  await withTelegram([400, 200], async (calls) => {
    const res = makeRes();
    await orderHandler(makeReq({ body: { text: '<b>Заказ без закрытого тега', phone: '+996555123456' } }), res);
    assert.equal(res.statusCode, 200);
    assert.equal(calls.length, 2);
    assert.equal(calls[1].body.parse_mode, undefined);
    assert.equal(calls[1].body.text, 'Заказ без закрытого тега');
  });
});

test('api/order: без настроек Telegram — 500, клиент покажет запасной WhatsApp', async () => {
  const prev = { token: process.env.TELEGRAM_BOT_TOKEN, chat: process.env.TELEGRAM_CHAT_ID };
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.TELEGRAM_CHAT_ID;
  const errors = console.error;
  console.error = () => {};
  try {
    const res = makeRes();
    await orderHandler(makeReq({ body: { text: 'Заказ', phone: '+996555123456' } }), res);
    assert.equal(res.statusCode, 500);
    assert.equal(res.json().ok, false);
  } finally {
    console.error = errors;
    if (prev.token !== undefined) process.env.TELEGRAM_BOT_TOKEN = prev.token;
    if (prev.chat !== undefined) process.env.TELEGRAM_CHAT_ID = prev.chat;
  }
});
