const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const siteConfig = require('./siteConfig.js');
const app = require('./app.js');

test('Шаг 2: siteConfig.js содержит точные реальные данные 3 моделей и сменного картриджа', () => {
  assert.equal(siteConfig.brand, 'AERA');
  assert.equal(siteConfig.currency, 'KGS');
  assert.equal(siteConfig.models.length, 3);

  const [compact, sense, prox] = siteConfig.models;

  // 1. AERA Compact (AR-6614)
  assert.equal(compact.name, 'AERA Compact');
  assert.equal(compact.sku, 'AR-6614');
  assert.equal(compact.badge, 'ДЛЯ СПАЛЬНИ И ДЕТСКОЙ • ДО 25 М²');
  assert.equal(compact.price, 3990);
  assert.equal(compact.oldPrice, 5200);
  assert.equal(compact.plusPrice, null);
  assert.equal(compact.spareFilterStock, 0);
  assert.equal(compact.powerW, 35);
  assert.equal(compact.cadr, 180);
  assert.equal(compact.heightCm, 48);
  assert.equal(compact.dimensions, '256×128×480 мм');
  assert.equal(compact.weightKg, 1.75);
  assert.equal(compact.weight, '1.75 кг');
  assert.equal(compact.stockCount, 4);
  assert.equal(compact.stockLabel, 'Осталось 4 шт');
  assert.equal(compact.specs.area, 'До 25 м²');
  assert.equal(compact.noiseDb, 28);
  assert.equal(compact.packages.base.price, 3990);
  assert.equal(compact.packages.plus, null);

  // 2. AERA Sense (AR-6662 — ХИТ ПРОДАЖ)
  assert.equal(sense.name, 'AERA Sense');
  assert.equal(sense.sku, 'AR-6662');
  assert.equal(sense.isHit, true);
  assert.equal(sense.badge, '★ ВЫБОР 70% В БИШКЕКЕ • ДО 30 М²');
  assert.equal(sense.price, 5490);
  assert.equal(sense.oldPrice, 7200);
  assert.equal(sense.plusPrice, 6180);
  assert.equal(sense.spareFilterStock, 8);
  assert.equal(sense.powerW, 35);
  assert.equal(sense.cadr, 240);
  assert.equal(sense.heightCm, 57);
  assert.equal(sense.dimensions, '320×165×570 мм');
  assert.equal(sense.weightKg, 2.85);
  assert.equal(sense.weight, '2.85 кг');
  assert.equal(sense.stockCount, 12);
  assert.equal(sense.stockLabel, 'Осталось 12 шт');
  assert.equal(sense.specs.area, 'До 30 м²');
  assert.equal(sense.noiseDb, 28);
  assert.match(sense.specs.display, /LCD-дисплей/i);
  assert.match(sense.specs.display, /PM2\.5/i);
  assert.match(sense.specs.display, /TVOC/i);
  assert.equal(sense.packages.base.price, 5490);
  assert.equal(sense.packages.plus.price, 6180);
  assert.equal(sense.packages.plus.extraFilterPrice, 690);

  // 3. AERA Pro X (AR-669 — ФЛАГМАН 360°)
  assert.equal(prox.name, 'AERA Pro X');
  assert.equal(prox.sku, 'AR-669');
  assert.equal(prox.isFlagship, true);
  assert.equal(prox.badge, 'ФЛАГМАН 360° • ДЛЯ ЗАЛА И СТУДИИ 30–50 М²');
  assert.equal(prox.price, 7990);
  assert.equal(prox.oldPrice, 10500);
  assert.equal(prox.plusPrice, 8780);
  assert.equal(prox.spareFilterStock, 2);
  assert.equal(prox.powerW, 35);
  assert.equal(prox.cadr, 320);
  assert.equal(prox.heightCm, 63);
  assert.equal(prox.dimensions, '260×260×630 мм');
  assert.equal(prox.weightKg, 3.5);
  assert.equal(prox.weight, '3.5 кг');
  assert.equal(prox.stockCount, 3);
  assert.equal(prox.stockLabel, 'Осталось 3 шт');
  assert.equal(prox.specs.area, '30–50 м²');
  assert.equal(prox.noiseDb, 28);
  assert.match(prox.specs.display, /OLED/i);
  assert.match(prox.specs.filtration, /360°/);
  assert.equal(prox.packages.base.price, 7990);
  assert.equal(prox.packages.plus.price, 8780);
  assert.equal(prox.packages.plus.extraFilterPrice, 790);

  // 4. Сменный картридж AERA HEPA H13 + Active Carbon, единый объект контактов siteConfig.contacts и секция beforeAfter
  assert.equal(siteConfig.filterCartridge.standalonePrice, 1290);
  assert.equal(siteConfig.filterCartridge.bundlePrice, 690);
  assert.equal(siteConfig.filterCartridge.savings, 600);
  assert.ok(siteConfig.contacts, 'В siteConfig должен быть единый объект contacts');
  assert.equal(siteConfig.contacts.phoneHref, 'tel:+996706152244');
  assert.equal(siteConfig.contacts.phoneDisplay, '+996 (706) 15-22-44');
  assert.equal(siteConfig.contacts.instagramHandle, '@aera.kg');
  assert.equal(siteConfig.contacts.instagramHref, 'https://www.instagram.com/aera.kg/');
  assert.equal(siteConfig.PHONE_HREF, siteConfig.contacts.phoneHref);
  assert.equal(siteConfig.PHONE_DISPLAY, siteConfig.contacts.phoneDisplay);
  assert.equal(siteConfig.WHATSAPP_HREF, siteConfig.contacts.whatsappHref);
  assert.ok(siteConfig.contacts.whatsappHref.startsWith('https://wa.me/996706152244?text='));
  assert.ok(siteConfig.beforeAfter, 'В siteConfig должен быть объект beforeAfter');
  assert.match(siteConfig.beforeAfter.title, /Дымовой тест за 5 секунд/);
  assert.match(siteConfig.beforeAfter.economyBadgeText, /Потребление всего 35 Вт — около 26–41 сом в месяц/);
  assert.equal(siteConfig.beforeAfter.winterFilterPrice, 690);

  // 5. 4 ступени очистки воздуха
  assert.equal(siteConfig.filtrationStages.length, 4);
  assert.equal(siteConfig.filtrationStages[0].title, 'Pre-Filter');
  assert.equal(siteConfig.filtrationStages[1].title, 'HEPA H13');
  assert.match(siteConfig.filtrationStages[2].title, /Сотовый активированный уголь/i);
  assert.match(siteConfig.filtrationStages[3].title, /Ионизатор 20 млн ионов/i);
});

test('Шаг 3: В корневом проекте нет запрещенных демо-текстов и соблюдена структура', () => {
  const rootFiles = ['index.html', 'quiz.html', 'styles.css', 'siteConfig.js', 'app.js'];
  const forbiddenPatterns = [
    /Швейцар/i,
    /5\s*лет/i,
    /7\s*дней/i,
    /тест-драйв/i,
    /5\s*408/,
    /Орион/i,
    /Orion/i,
    /38\s*900/,
    /64\s*900/,
    /98\s*000/,
    /₽/,
    /Токтогула/i,
    /Исанова/i
  ];

  for (const file of rootFiles) {
    const fullPath = path.join(__dirname, file);
    assert.ok(fs.existsSync(fullPath), `Файл должен существовать: ${file}`);
    const content = fs.readFileSync(fullPath, 'utf8');
    for (const pattern of forbiddenPatterns) {
      assert.equal(
        pattern.test(content),
        false,
        `Файл ${file} не должен содержать запрещенный паттерн ${pattern}`
      );
    }
  }

  // Проверяем корневой index.html и quiz.html (продакшен, без noindex)
  const indexHtml = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const quizHtml = fs.readFileSync(path.join(__dirname, 'quiz.html'), 'utf8');
  assert.equal(/noindex/i.test(indexHtml), false, 'В продакшен index.html не должно быть noindex');
  assert.equal(/noindex/i.test(quizHtml), false, 'В продакшен quiz.html не должно быть noindex');
  assert.match(indexHtml, /href="\/styles\.css"/);
  assert.match(indexHtml, /src="\/app\.js"/);
  assert.match(indexHtml, /id="vb-models"/);
  assert.match(indexHtml, /id="pick"/);
  assert.match(indexHtml, /id="vb-aqi-bar"/);
  assert.match(indexHtml, /id="vb-mobile-bar"/);
  assert.match(indexHtml, /id="delivery"/);
  assert.match(indexHtml, /id="faq"/);
  assert.match(indexHtml, /1691984986055576/);
  assert.match(indexHtml, /996706152244/);
  assert.equal(/после проверки/i.test(indexHtml), false, 'В index.html не должно быть строк про оплату после проверки');
  assert.equal(/после проверки/i.test(quizHtml), false, 'В quiz.html не должно быть строк про оплату после проверки');
  assert.match(indexHtml, /class="brand-avatar"/);
  assert.match(indexHtml, /class="contact-avatar"/);
  assert.match(indexHtml, /data-contact-instagram/);
  assert.match(indexHtml, /class="quiz-steps"/);
  assert.match(indexHtml, /class="section section--quiz"/);
  assert.equal(/class="hero-eyebrow"/.test(indexHtml), false, 'В hero не должно быть плашки hero-eyebrow');
  assert.equal(/class="hero-facts"/.test(indexHtml), false, 'В hero не должно быть блока hero-facts');
  assert.equal(/class="hero-media"/.test(indexHtml), false, 'В hero не должно быть фото hero-media');
  assert.equal(/class="delivery-photo"/.test(indexHtml), false, 'В delivery не должно быть отдельного фото очистителя');
});

test('Шаг 1: Умный конфигуратор динамически меняет рекомендуемую модель по площади, ползунку и приоритету', () => {
  // Выбор по кнопкам площади: До 25 м², До 30 м², 30–50 м²
  assert.equal(
    app.getRecommendedModel({ areaId: 'compact', lastChanged: 'area' }).name,
    'AERA Compact'
  );
  assert.equal(
    app.getRecommendedModel({ areaId: 'sense', lastChanged: 'area' }).name,
    'AERA Sense'
  );
  assert.equal(
    app.getRecommendedModel({ areaId: 'prox', lastChanged: 'area' }).name,
    'AERA Pro X'
  );

  // Выбор по приоритету
  assert.equal(
    app.getRecommendedModel({ priorityId: 'bedroom', lastChanged: 'priority' }).name,
    'AERA Compact'
  );
  assert.equal(
    app.getRecommendedModel({ priorityId: 'smog_auto', lastChanged: 'priority' }).name,
    'AERA Sense'
  );
  assert.equal(
    app.getRecommendedModel({ priorityId: 'max_360', lastChanged: 'priority' }).name,
    'AERA Pro X'
  );

  // Выбор по ползунку площади (граничные значения: до 25 м² -> compact, 26..30 м² -> sense, 31..60 м² -> prox)
  assert.equal(app.getRecommendedModel({ sqm: 10, lastChanged: 'slider' }).id, 'compact');
  assert.equal(app.getRecommendedModel({ sqm: 20, lastChanged: 'slider' }).id, 'compact');
  assert.equal(app.getRecommendedModel({ sqm: 25, lastChanged: 'slider' }).id, 'compact');
  assert.equal(app.getRecommendedModel({ sqm: 26, lastChanged: 'slider' }).id, 'sense');
  assert.equal(app.getRecommendedModel({ sqm: 30, lastChanged: 'slider' }).id, 'sense');
  assert.equal(app.getRecommendedModel({ sqm: 31, lastChanged: 'slider' }).id, 'prox');
  assert.equal(app.getRecommendedModel({ sqm: 40, lastChanged: 'slider' }).id, 'prox');
  assert.equal(app.getRecommendedModel({ sqm: 50, lastChanged: 'slider' }).id, 'prox');
  assert.equal(app.getRecommendedModel({ sqm: 60, lastChanged: 'slider' }).id, 'prox');

  // Расчет времени очистки (включая некорректные и граничные входы)
  assert.equal(typeof app.calculateCleaningMinutes(20, 180), 'number');
  assert.ok(app.calculateCleaningMinutes(20, 180) >= 4);
  assert.ok(app.calculateCleaningMinutes(0, 0) >= 4);
  assert.ok(app.calculateCleaningMinutes(-10, null) >= 4);
});

test('Шаг 1 и Шаг 2: Корзина считает приборы, комплекты «Базовый» / «Плюс» и апсейл фильтра (+690/+790 сом с прибором / 1 290 сом отдельно)', () => {
  const store = app.createCartStore([]);
  assert.equal(store.getState().totalCount, 0);
  assert.equal(store.getState().totalAmount, 0);

  // Добавляем AERA Compact Базовый (3 990 сом)
  store.addPurifier('compact', 'base', 1);
  assert.equal(store.getState().totalCount, 1);
  assert.equal(store.getState().totalAmount, 3990);

  // Добавляем запасной картридж по акции к заказу (+690 сом)
  store.addFilterAddon(1);
  assert.equal(store.getState().totalCount, 2);
  assert.equal(store.getState().filterUnitPrice, 690);
  assert.equal(store.getState().totalAmount, 3990 + 690);

  // Если удалить прибор из корзины, фильтр отдельно стоит 1 290 сом
  store.removeItem('compact__base');
  assert.equal(store.getState().hasPurifier, false);
  assert.equal(store.getState().filterUnitPrice, 1290);
  assert.equal(store.getState().totalAmount, 1290);

  // Добавляем AERA Pro X в комплекте «Плюс» (8 780 сом) — фильтр-бочонок по спеццене 790 сом
  store.addPurifier('prox', 'plus', 1);
  assert.equal(store.getState().hasPurifier, true);
  assert.equal(store.getState().filterUnitPrice, 790);
  assert.equal(store.getState().totalAmount, 8780 + 790);

  // Проверка выбора способа оплаты
  store.setPaymentMethod('Optima Pay');
  assert.equal(store.getState().selectedPayment, 'Optima Pay');
});

test('Форматирование и строгая валидация кыргызстанского номера +996 (___) __-__-__', () => {
  assert.equal(app.formatKyrgyzPhone(''), '');
  assert.equal(app.formatKyrgyzPhone('+996'), '');
  assert.equal(app.formatKyrgyzPhone('+996 ('), '');
  assert.equal(app.formatKyrgyzPhone('0555123456'), '+996 (555) 12-34-56');
  assert.equal(app.formatKyrgyzPhone('+996 (0555123456'), '+996 (555) 12-34-56');
  assert.equal(app.formatKyrgyzPhone('996700998877'), '+996 (700) 99-88-77');
  assert.equal(app.formatKyrgyzPhone('555909090'), '+996 (555) 90-90-90');
  // 3 цифры оператора не должны замыкать скобку до ввода 4-й цифры, чтобы Backspace не застревал
  assert.equal(app.formatKyrgyzPhone('+996 (555'), '+996 (555');

  // Строгая проверка ровно 9 абонентских цифр (без учета кода страны 996)
  assert.equal(app.isValidKyrgyzPhone('+996 (555) 90-90-90'), true);
  assert.equal(app.isValidKyrgyzPhone('0555909090'), true);
  assert.equal(app.isValidKyrgyzPhone('+996 (55'), false);
  assert.equal(app.isValidKyrgyzPhone('+996 (555) 12-3'), false);
  assert.equal(app.isValidKyrgyzPhone('+996 (555) 12-34-5'), false);
});

test('Шаг 4: Отправка заказа вызывает fbq Lead (USD + eventID), синхронно открывает WhatsApp до завершения fetch, экранирует HTML для Telegram и передает UTM', async () => {
  const callOrder = [];
  const fbqCalls = [];
  globalThis.window = {
    location: {
      search: '?utm_source=instagram&utm_medium=cpc&utm_campaign=bishkek_<smog>&utm_content=a%26b'
    },
    fbq: (...args) => {
      callOrder.push('fbq');
      fbqCalls.push(args);
    },
    open: (url) => {
      callOrder.push('window.open');
      globalThis.window.__openedUrl = url;
    }
  };

  let capturedFetchUrl = null;
  let capturedFetchOptions = null;
  const mockFetch = async (url, options) => {
    await new Promise((r) => setTimeout(r, 20));
    callOrder.push('fetch.resolved');
    capturedFetchUrl = url;
    capturedFetchOptions = options;
    return { ok: true, status: 200 };
  };

  const result = await app.submitOrder(
    {
      source: 'Купить в 1 клик',
      name: 'Азамат & Айгуль <VIP>',
      phone: '+996 (555) 12-34-56',
      modelName: 'AERA Sense',
      packageName: 'Плюс с запасным фильтром',
      modelAndPackage: 'AERA Sense (Комплект «Плюс (2 сезона)»)',
      paymentMethod: 'MBank',
      totalAmount: 6180
    },
    { fetchImpl: mockFetch }
  );

  // window.open обязан вызываться синхронно ДО завершения сетевого запроса fetch (защита от блокировщика попапов)
  assert.deepEqual(callOrder, ['fbq', 'window.open', 'fetch.resolved']);

  // 1. Проверка fbq('track', 'Lead', { value: usd, currency: 'USD', kgs_value: totalAmount, content_name }, { eventID })
  assert.equal(fbqCalls.length, 1);
  assert.equal(fbqCalls[0][0], 'track');
  assert.equal(fbqCalls[0][1], 'Lead');
  assert.deepEqual(fbqCalls[0][2], {
    value: app.convertKgsToMetaUsd(6180),
    currency: 'USD',
    kgs_value: 6180,
    content_name: 'AERA Sense'
  });
  assert.ok(fbqCalls[0][3] && typeof fbqCalls[0][3].eventID === 'string' && fbqCalls[0][3].eventID.startsWith('aera_lead_'));

  // 2. Проверка POST-запроса в Telegram Bot API и HTML-экранирования
  assert.equal(capturedFetchUrl, siteConfig.ORDER_ENDPOINT);
  assert.equal(siteConfig.TELEGRAM_BOT_TOKEN, '', 'Токен бота не должен храниться в клиентском коде');
  assert.equal(capturedFetchOptions.method, 'POST');
  assert.equal(capturedFetchOptions.keepalive, true);
  const parsedBody = JSON.parse(capturedFetchOptions.body);
  assert.equal(parsedBody.meta_event_id, fbqCalls[0][3].eventID);
  assert.equal(parsedBody.chat_id, '');
  assert.equal(parsedBody.customer_name, 'Азамат & Айгуль <VIP>');
  assert.match(parsedBody.text, /Азамат &amp; Айгуль &lt;VIP&gt;/);
  assert.match(parsedBody.text, /bishkek_&lt;smog&gt;/);
  assert.match(parsedBody.text, /a&amp;b/);
  assert.equal(parsedBody.phone, '+996 (555) 12-34-56');
  assert.equal(parsedBody.model, 'AERA Sense');
  assert.equal(parsedBody.package, 'Плюс с запасным фильтром');
  assert.equal(parsedBody.payment_method, 'MBank');
  assert.equal(parsedBody.total_amount, 6180);
  assert.equal(parsedBody.currency, 'KGS');
  assert.equal(parsedBody.utm.utm_source, 'instagram');
  assert.equal(parsedBody.utm.utm_campaign, 'bishkek_<smog>');

  // 3. Проверка текста и URL WhatsApp
  const expectedText =
    'Здравствуйте, AERA! Хочу заказать: AERA Sense (Комплект «Плюс (2 сезона)») на сумму 6180 сом. Способ оплаты: MBank. Мой номер: +996 (555) 12-34-56.';
  assert.equal(result.whatsappText, expectedText);
  assert.equal(
    result.whatsappUrl,
    `https://wa.me/${siteConfig.WHATSAPP_NUMBER}?text=${encodeURIComponent(expectedText)}`
  );
  assert.equal(globalThis.window.__openedUrl, result.whatsappUrl);

  // 4. Клик по кнопке WhatsApp отправляет уведомление в Telegram (/api/order с event_type: whatsapp_click)
  const waFetchCalls = [];
  const gtagCalls = [];
  globalThis.window.gtag = (...args) => gtagCalls.push(args);
  app.trackWhatsAppClick('hero', {
    force: true,
    modelName: 'AERA Sense',
    page: '/',
    fetchImpl: async (url, opts) => {
      waFetchCalls.push({ url, opts });
      return { ok: true, status: 200 };
    }
  });
  assert.deepEqual(gtagCalls, [['event', 'whatsapp_click', { button_location: 'hero' }]]);
  assert.equal(waFetchCalls.length, 1);
  assert.equal(waFetchCalls[0].url, siteConfig.ORDER_ENDPOINT);
  assert.equal(waFetchCalls[0].opts.keepalive, true);
  const waBody = JSON.parse(waFetchCalls[0].opts.body);
  assert.equal(waBody.event_type, 'whatsapp_click');
  assert.equal(waBody.placement, 'hero');
  assert.match(waBody.text, /Клик по кнопке WhatsApp/);
  assert.match(waBody.text, /Первый экран/);
  assert.match(waBody.text, /AERA Sense/);

  // 5. api/order.js принимает event_type: whatsapp_click без телефона, но отклоняет пустой заказ без телефона
  const orderHandler = require('./api/order.js');
  const prevToken = process.env.TELEGRAM_BOT_TOKEN;
  const prevChat = process.env.TELEGRAM_CHAT_ID;
  const prevFetch = globalThis.fetch;
  try {
    process.env.TELEGRAM_BOT_TOKEN = 'test-token';
    process.env.TELEGRAM_CHAT_ID = '-100123';
    const tgSent = [];
    globalThis.fetch = async (url, opts) => {
      tgSent.push({ url, body: JSON.parse(opts.body) });
      return { ok: true, status: 200 };
    };
    const makeRes = () => {
      const r = { statusCode: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v; }, end(s) { this.body = s; } };
      return r;
    };
    const waRes = makeRes();
    await orderHandler({ method: 'POST', headers: { host: 'aera-kg.vercel.app', origin: 'https://aera-kg.vercel.app' }, body: waBody }, waRes);
    assert.equal(waRes.statusCode, 200);
    assert.equal(tgSent.length, 1);
    assert.match(tgSent[0].body.text, /Клик по кнопке WhatsApp/);

    const badRes = makeRes();
    await orderHandler({ method: 'POST', headers: {}, body: { text: 'Обычный заказ без телефона' } }, badRes);
    assert.equal(badRes.statusCode, 400);
  } finally {
    if (prevToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = prevToken;
    if (prevChat === undefined) delete process.env.TELEGRAM_CHAT_ID;
    else process.env.TELEGRAM_CHAT_ID = prevChat;
    globalThis.fetch = prevFetch;
  }
});

test('Аналитика: Meta Pixel (Contact, ViewContent, AddToCart), GA4 (phone_click, generate_lead) и сохранение UTM/fbclid в sessionStorage', async () => {
  const fbqCalls = [];
  const gtagCalls = [];
  const store = new Map();
  const prevWindow = globalThis.window;

  globalThis.window = {
    location: { search: '?utm_source=ig&utm_medium=paid&utm_campaign=sense_3011&fbclid=FB123' },
    sessionStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); }
    },
    fbq: (...args) => { fbqCalls.push(args); },
    gtag: (...args) => { gtagCalls.push(args); },
    open: () => {}
  };

  try {
    // 1. Сохранение UTM + fbclid в sessionStorage и восстановление на странице без query string
    const firstUtm = app.extractUtmParams();
    assert.equal(firstUtm.utm_source, 'ig');
    assert.equal(firstUtm.utm_medium, 'paid');
    assert.equal(firstUtm.fbclid, 'FB123');

    globalThis.window.location.search = '';
    const restoredUtm = app.extractUtmParams();
    assert.equal(restoredUtm.utm_source, 'ig');
    assert.equal(restoredUtm.utm_campaign, 'sense_3011');
    assert.equal(restoredUtm.fbclid, 'FB123');

    // 2. WhatsApp & Phone клики -> fbq Contact (+ eventID) + gtag whatsapp_click / phone_click
    app.trackWhatsAppClick('hero');
    app.trackWhatsAppClick('order_success');
    app.trackPhoneClick('header');
    assert.equal(fbqCalls[0][0], 'track');
    assert.equal(fbqCalls[0][1], 'Contact');
    assert.deepEqual(fbqCalls[0][2], { content_name: 'whatsapp', content_category: 'hero' });
    assert.ok(fbqCalls[0][3] && fbqCalls[0][3].eventID.startsWith('aera_contact_'));
    assert.equal(fbqCalls[1][0], 'track');
    assert.equal(fbqCalls[1][1], 'Contact');
    assert.deepEqual(fbqCalls[1][2], { content_name: 'phone', content_category: 'header' });
    assert.ok(fbqCalls[1][3] && fbqCalls[1][3].eventID.startsWith('aera_contact_'));
    assert.deepEqual(gtagCalls[0], ['event', 'whatsapp_click', { button_location: 'hero' }]);
    assert.deepEqual(gtagCalls[1], ['event', 'whatsapp_click', { button_location: 'order_success' }]);
    assert.deepEqual(gtagCalls[2], ['event', 'phone_click', { button_location: 'header' }]);

    // 3. ViewContent + AddToCart + InitiateCheckout (в USD для Meta Pixel, в KGS для GA4)
    const sense = app.getModelById('sense');
    const expectedSenseUsd = app.convertKgsToMetaUsd(5490);
    assert.equal(expectedSenseUsd, 62.78);
    app.trackViewContent(sense, 'base');
    app.trackAddToCart({ id: sense.sku, name: sense.name, variant: 'base', price: sense.price, quantity: 1 });
    app.trackInitiateCheckout({
      items: [{ type: 'purifier', modelId: 'sense', name: 'AERA Sense', unitPrice: 5490, qty: 1 }],
      totalCount: 1,
      totalAmount: 5490
    });
    assert.equal(fbqCalls[2][1], 'ViewContent');
    assert.deepEqual(fbqCalls[2][2], {
      content_ids: ['AR-6662'],
      content_name: 'AERA Sense',
      content_type: 'product',
      value: expectedSenseUsd,
      currency: 'USD',
      kgs_value: 5490
    });
    assert.ok(fbqCalls[2][3] && fbqCalls[2][3].eventID.startsWith('aera_vc_'));
    assert.equal(fbqCalls[3][1], 'AddToCart');
    assert.deepEqual(fbqCalls[3][2], {
      content_ids: ['AR-6662'],
      content_name: 'AERA Sense',
      content_type: 'product',
      value: expectedSenseUsd,
      currency: 'USD',
      kgs_value: 5490,
      num_items: 1
    });
    assert.ok(fbqCalls[3][3] && fbqCalls[3][3].eventID.startsWith('aera_atc_'));
    assert.equal(fbqCalls[4][1], 'InitiateCheckout');
    assert.deepEqual(fbqCalls[4][2], {
      content_ids: ['AR-6662'],
      content_type: 'product',
      num_items: 1,
      value: expectedSenseUsd,
      currency: 'USD',
      kgs_value: 5490
    });
    assert.ok(fbqCalls[4][3] && fbqCalls[4][3].eventID.startsWith('aera_ic_'));

    // 4. Meta Conversions API (CAPI) в api/order.js: дедупликация по event_id, SHA-256 ph/fn, USD value
    const orderHandler = require('./api/order.js');
    const prevTgToken = process.env.TELEGRAM_BOT_TOKEN;
    const prevTgChat = process.env.TELEGRAM_CHAT_ID;
    const prevCapiToken = process.env.META_CAPI_ACCESS_TOKEN;
    const prevPixelId = process.env.META_PIXEL_ID;
    const prevFetch = globalThis.fetch;
    try {
      process.env.TELEGRAM_BOT_TOKEN = 'tg-token';
      process.env.TELEGRAM_CHAT_ID = '-100999';
      process.env.META_CAPI_ACCESS_TOKEN = 'capi-test-token';
      process.env.META_PIXEL_ID = '1691984986055576';
      const calls = [];
      globalThis.fetch = async (url, opts) => {
        calls.push({ url, body: JSON.parse(opts.body) });
        return { ok: true, status: 200 };
      };
      const capiRes = { statusCode: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v; }, end(s) { this.body = s; } };
      await orderHandler(
        {
          method: 'POST',
          headers: {
            host: 'aera-kg.vercel.app',
            origin: 'https://aera-kg.vercel.app',
            'x-forwarded-for': '203.0.113.10, 10.0.0.1',
            'user-agent': 'Mozilla/5.0 TestAgent'
          },
          body: {
            text: '<b>Заказ</b>',
            phone: '+996 (700) 11-22-33',
            customer_name: 'Азамат Тест',
            model: 'AERA Sense',
            package: 'Базовый',
            total_amount: 5490,
            meta_event_id: 'aera_lead_dedup_123',
            meta_fbp: 'fb.1.1700000000.99999',
            utm: { utm_source: 'ig', utm_medium: 'paid', fbclid: 'FB123' }
          }
        },
        capiRes
      );
      assert.equal(capiRes.statusCode, 200);
      const capiCall = calls.find((c) => c.url.includes('graph.facebook.com/v21.0/1691984986055576/events'));
      assert.ok(capiCall, 'api/order должен отправлять серверное событие Lead в Meta CAPI при наличии META_CAPI_ACCESS_TOKEN');
      const ev = capiCall.body.data[0];
      assert.equal(ev.event_name, 'Lead');
      assert.equal(ev.event_id, 'aera_lead_dedup_123');
      assert.equal(ev.action_source, 'website');
      assert.equal(ev.custom_data.currency, 'USD');
      assert.equal(ev.custom_data.value, 62.78);
      assert.equal(ev.user_data.client_ip_address, '203.0.113.10');
      assert.equal(ev.user_data.fbp, 'fb.1.1700000000.99999');
      assert.ok(ev.user_data.fbc.endsWith('.FB123'));
      assert.equal(ev.user_data.ph.length, 1);
      assert.equal(ev.user_data.ph[0].length, 64);
      assert.equal(ev.user_data.fn.length, 1);
      assert.equal(ev.user_data.fn[0].length, 64);
    } finally {
      if (prevTgToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
      else process.env.TELEGRAM_BOT_TOKEN = prevTgToken;
      if (prevTgChat === undefined) delete process.env.TELEGRAM_CHAT_ID;
      else process.env.TELEGRAM_CHAT_ID = prevTgChat;
      if (prevCapiToken === undefined) delete process.env.META_CAPI_ACCESS_TOKEN;
      else process.env.META_CAPI_ACCESS_TOKEN = prevCapiToken;
      if (prevPixelId === undefined) delete process.env.META_PIXEL_ID;
      else process.env.META_PIXEL_ID = prevPixelId;
      globalThis.fetch = prevFetch;
    }

    // 5. submitOrder отправляет generate_lead в GA4 и подтягивает сохранённые UTM из sessionStorage
    const res = await app.submitOrder(
      { name: 'Тест', phone: '+996 (700) 11-22-33', modelName: 'AERA Sense', packageName: 'Базовый', totalAmount: 5490 },
      { fetchImpl: async () => ({ ok: true }), openWhatsApp: false }
    );
    assert.equal(res.order.utm.utm_source, 'ig');
    assert.equal(res.order.utm.fbclid, 'FB123');
    const leadGtag = gtagCalls.find((c) => c[0] === 'event' && c[1] === 'generate_lead');
    assert.ok(leadGtag, 'submitOrder должен отправлять событие generate_lead в GA4');
    assert.equal(leadGtag[2].value, 5490);
    assert.equal(leadGtag[2].currency, 'KGS');
  } finally {
    globalThis.window = prevWindow;
  }
});

test('Приоритеты 1 и 3: Умное определение операторов КР, расчет суточных литров, калькулятор электроэнергии и быстрый чат WhatsApp', () => {
  // 1. Определение мобильных операторов Кыргызстана
  const mega = app.detectKyrgyzOperator('+996 (555) 12-34-56');
  assert.equal(mega.code, '555');
  assert.equal(mega.operatorId, 'mega');
  assert.equal(mega.operatorName, 'Mega');
  assert.equal(mega.isKnownOperator, true);
  assert.equal(mega.isValidLength, true);

  const oshka = app.detectKyrgyzOperator('0700 99 88 77');
  assert.equal(oshka.code, '700');
  assert.equal(oshka.operatorId, 'o');
  assert.equal(oshka.operatorName, 'O!');
  assert.equal(oshka.isKnownOperator, true);
  assert.equal(oshka.isValidLength, true);

  const beeline = app.detectKyrgyzOperator('0770112233');
  assert.equal(beeline.code, '770');
  assert.equal(beeline.operatorId, 'beeline');
  assert.equal(beeline.operatorName, 'Beeline');
  assert.equal(beeline.isKnownOperator, true);
  assert.equal(beeline.isValidLength, true);

  const bishkekLandline = app.detectKyrgyzOperator('+996 (312) 60-00-00');
  assert.equal(bishkekLandline.code, '312');
  assert.equal(bishkekLandline.operatorId, 'kt');
  assert.equal(bishkekLandline.isKnownOperator, true);

  const unknownOp = app.detectKyrgyzOperator('+996 (123) 45-67-89');
  assert.equal(unknownOp.code, '123');
  assert.equal(unknownOp.isKnownOperator, false);
  assert.equal(unknownOp.isValidLength, true);

  const emptyOp = app.detectKyrgyzOperator('');
  assert.equal(emptyOp.code, '');
  assert.equal(emptyOp.isKnownOperator, false);
  assert.equal(emptyOp.isValidLength, false);

  // 2. Расчет суточного объема очищенного воздуха в литрах
  assert.equal(app.calculateDailyLiters(180), 4320000);
  assert.equal(app.calculateDailyLiters(240), 5760000);
  assert.equal(app.calculateDailyLiters(320), 7680000);
  assert.equal(app.calculateDailyLiters(0), 0);

  // 3. Калькулятор экономии электроэнергии по тарифу Бишкека (35 Вт, 1.11 сом/кВт·ч)
  const cost24 = app.calculateElectricityCost(24, 35, 1.11);
  assert.equal(cost24.hoursPerDay, 24);
  assert.equal(cost24.dailyKwh, 0.84);
  assert.equal(cost24.dailyCostSom, 0.93);
  assert.equal(cost24.monthlyCostSom, 28);

  const cost8 = app.calculateElectricityCost(8, 35, 1.11);
  assert.equal(cost8.hoursPerDay, 8);
  assert.equal(cost8.dailyKwh, 0.28);
  assert.equal(cost8.dailyCostSom, 0.31);
  assert.equal(cost8.monthlyCostSom, 9);

  // 4. Ссылка быстрого чата консультации в WhatsApp
  const quickWaUrl = app.buildQuickWhatsAppChatUrl();
  assert.ok(quickWaUrl.startsWith(`https://wa.me/${siteConfig.WHATSAPP_NUMBER}?text=`));
  assert.ok(
    decodeURIComponent(quickWaUrl).includes(
      'Здравствуйте! Помогите, пожалуйста, подобрать очиститель AERA для квартиры'
    )
  );
});

test('Приоритет 2 и 3.4: SEO мета-теги Open Graph, Twitter Card, Schema.org JSON-LD (KGS), manifest.json и локальные SVG-ассеты', () => {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');

  // 1. Open Graph и Twitter Card
  assert.match(html, /property="og:title"/);
  assert.match(html, /property="og:description"/);
  assert.match(html, /property="og:image"\s+content="https:\/\/aera-kg\.vercel\.app\/assets\/og-image\.jpg"/);
  assert.match(html, /property="og:url"\s+content="https:\/\/aera-kg\.vercel\.app\/"/);
  assert.match(html, /property="og:type"\s+content="website"/);
  assert.match(html, /name="twitter:card"\s+content="summary_large_image"/);
  assert.match(html, /name="theme-color"\s+content="#17603A"/);
  assert.match(html, /rel="icon"\s+type="image\/svg\+xml"\s+href="\/assets\/favicon\.svg"/);
  assert.match(html, /rel="manifest"\s+href="\/manifest\.json"/);

  // 2. Валидация Schema.org JSON-LD (Store + 3 отдельных Product + FAQPage)
  const jsonLdMatch = html.match(/<script type="application\/ld\+json" id="schema-jsonld">([\s\S]*?)<\/script>/);
  assert.ok(jsonLdMatch, 'В index.html должен присутствовать блок #schema-jsonld');
  const schemaData = JSON.parse(jsonLdMatch[1]);
  assert.equal(schemaData['@context'], 'https://schema.org');
  assert.ok(Array.isArray(schemaData['@graph']));

  const storeNode = schemaData['@graph'].find((n) => n['@type'] === 'Store');
  const productNodes = schemaData['@graph'].filter((n) => n['@type'] === 'Product');
  const faqNode = schemaData['@graph'].find((n) => n['@type'] === 'FAQPage');

  assert.ok(storeNode, 'JSON-LD должен содержать Store');
  assert.equal(storeNode.address.addressLocality, 'Бишкек');
  assert.equal(storeNode.currenciesAccepted, 'KGS');
  assert.equal(storeNode.telephone, '+996706152244');

  assert.equal(productNodes.length, 3, 'JSON-LD должен содержать 3 отдельных Product');
  const compactSchema = productNodes.find((n) => n.sku === 'AR-6614');
  const senseSchema = productNodes.find((n) => n.sku === 'AR-6662');
  const proxSchema = productNodes.find((n) => n.sku === 'AR-669');
  assert.equal(compactSchema.offers.price, '3990');
  assert.equal(senseSchema.offers[0].price, '5490');
  assert.equal(proxSchema.offers[0].price, '7990');

  assert.ok(faqNode && Array.isArray(faqNode.mainEntity) && faqNode.mainEntity.length >= 4, 'JSON-LD должен содержать FAQPage');

  // Пререндер карточек в HTML, синонимы и hreflang
  const modelsBlockMatch = html.match(/<div id="vb-models" class="models-grid">([\s\S]*?)<\/section>/);
  assert.ok(modelsBlockMatch, 'В index.html должен быть блок #vb-models');
  assert.equal((modelsBlockMatch[1].match(/<article\b/g) || []).length, 3, 'В статичном HTML #vb-models должно быть 3 карточки');
  assert.ok(modelsBlockMatch[1].includes('href="/compact"'));
  assert.ok(modelsBlockMatch[1].includes('href="/sense"'));
  assert.ok(modelsBlockMatch[1].includes('href="/pro-x"'));
  for (const kw of ['воздухоочиститель', 'для квартиры', 'для дома', 'от пыли', 'цена']) {
    assert.ok(html.toLowerCase().includes(kw), `В index.html должен встречаться ключ "${kw}"`);
  }
  assert.match(html, /hreflang="ky"\s+href="https:\/\/aera-kg\.vercel\.app\/kg"/);

  // 3. Проверка manifest.json и всех локальных PNG/JPG/SVG-ассетов в /assets/
  const manifestRaw = fs.readFileSync(path.join(__dirname, 'manifest.json'), 'utf8');
  const manifest = JSON.parse(manifestRaw);
  assert.equal(manifest.theme_color, '#17603A');
  assert.equal(manifest.background_color, '#FFFFFF');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 1);

  const requiredAssets = [
    'assets/favicon.svg',
    'assets/avatar-mark.svg',
    'assets/instagram-avatar-green.png',
    'assets/og-image.jpg',
    'assets/purifier-compact.svg',
    'assets/purifier-sense.svg',
    'assets/purifier-prox.svg',
    'assets/filter-hepa.svg',
    'assets/hero-room.png',
    'assets/aera-compact-main.png',
    'assets/aera-sense-main.png',
    'assets/aera-prox-main.png'
  ];
  for (const relAsset of requiredAssets) {
    const fullAssetPath = path.join(__dirname, relAsset);
    assert.ok(fs.existsSync(fullAssetPath), `Файл ассета должен существовать: ${relAsset}`);
    if (relAsset.endsWith('.svg')) {
      const content = fs.readFileSync(fullAssetPath, 'utf8');
      assert.match(content, /<svg[\s>]/, `${relAsset} должен быть валидным SVG`);
    } else {
      assert.ok(fs.statSync(fullAssetPath).size > 1000, `${relAsset} не должен быть пустым`);
    }
  }
});

test('Продакшен-дизайн: соблюдены правила дизайна и нет AI-slop', () => {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const quizHtml = fs.readFileSync(path.join(__dirname, 'quiz.html'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, 'styles.css'), 'utf8');
  const combined = html + '\n' + quizHtml + '\n' + css;

  const forbiddenBoth = [
    /#FBF9F6/i,
    /#F5F3F0/i,
    /animate-/,
    /backdrop-filter/,
    /@keyframes/,
    /Instrument Serif/i,
    /arrow_forward/,
    /auto_awesome/,
    /•/,
    /→/,
    /border-left/i,
    /тих/i,
    /реальн/i
  ];
  for (const pat of forbiddenBoth) {
    assert.equal(pat.test(combined), false, `В продакшен-файлах не должно быть ${pat}`);
  }

  assert.equal(/\d+%/.test(html), false, 'В index.html не должно быть цифр с %');
  assert.equal(/\d+%/.test(quizHtml), false, 'В quiz.html не должно быть цифр с %');
  assert.match(html, /Golos[+ ]Text/);
  assert.match(css, /Golos Text/);
  assert.match(css, /scroll-snap-align:\s*start/);
  assert.match(css, /100dvh/);
  assert.equal((html.match(/closedby="any"/g) || []).length, 2);
  assert.equal((quizHtml.match(/closedby="any"/g) || []).length, 2);
  assert.match(html, /id="vb-mobile-bar"/);
  assert.match(html, /id="vb-aqi-bar"/);

  const webpFiles = [
    'assets/hero-room.webp',
    'assets/aera-compact-main.webp',
    'assets/aera-sense-main.webp',
    'assets/aera-prox-main.webp',
    'assets/aera-sense-smooth.webp',
    'assets/aera-prox-top.webp'
  ];
  for (const file of webpFiles) {
    const fullPath = path.join(__dirname, file);
    assert.ok(fs.existsSync(fullPath), `Файл WebP должен существовать: ${file}`);
    assert.ok(fs.statSync(fullPath).size > 1000, `Файл ${file} не должен быть пустым`);
  }
});

test('SEO-страницы (Compact, Sense, Pro X, Фильтры, Доставка и 6 статей): мета-теги, Schema.org, запреты и внутренние ссылки', () => {
  const pages = [
    { file: 'index.html', canonical: 'https://aera-kg.vercel.app/' },
    { file: 'kg.html', canonical: 'https://aera-kg.vercel.app/kg' },
    { file: 'quiz.html', canonical: 'https://aera-kg.vercel.app/quiz' },
    { file: 'compact.html', canonical: 'https://aera-kg.vercel.app/compact' },
    { file: 'sense.html', canonical: 'https://aera-kg.vercel.app/sense' },
    { file: 'pro-x.html', canonical: 'https://aera-kg.vercel.app/pro-x' },
    { file: 'filters.html', canonical: 'https://aera-kg.vercel.app/filters' },
    { file: 'delivery.html', canonical: 'https://aera-kg.vercel.app/delivery' },
    { file: 'blog/index.html', canonical: 'https://aera-kg.vercel.app/blog' },
    { file: 'blog/kak-vybrat-ochistitel-po-ploshchadi.html', canonical: 'https://aera-kg.vercel.app/blog/kak-vybrat-ochistitel-po-ploshchadi' },
    { file: 'blog/pomogaet-li-ochistitel-ot-smoga.html', canonical: 'https://aera-kg.vercel.app/blog/pomogaet-li-ochistitel-ot-smoga' },
    { file: 'blog/hepa-h13-chto-eto.html', canonical: 'https://aera-kg.vercel.app/blog/hepa-h13-chto-eto' },
    { file: 'blog/ochistitel-dlya-detskoy.html', canonical: 'https://aera-kg.vercel.app/blog/ochistitel-dlya-detskoy' },
    { file: 'blog/kogda-menyat-filtr-ochistitelya.html', canonical: 'https://aera-kg.vercel.app/blog/kogda-menyat-filtr-ochistitelya' },
    { file: 'blog/skolko-elektrichestva-potreblyaet-ochistitel.html', canonical: 'https://aera-kg.vercel.app/blog/skolko-elektrichestva-potreblyaet-ochistitel' }
  ];

  const sitemapXml = fs.readFileSync(path.join(__dirname, 'sitemap.xml'), 'utf8');
  const forbiddenSeo = [
    /•/,
    /→/,
    /тих/i,
    /реальн/i,
    /\d+%/,
    /лечит|вылечит|излечивает|избавит от астмы/i,
    /4\s*990|5\s*440|7\s*290|7\s*740|\b450\s*сом|\b950\s*сом/
  ];

  for (const page of pages) {
    const fullPath = path.join(__dirname, page.file);
    assert.ok(fs.existsSync(fullPath), `Страница должна существовать: ${page.file}`);
    const html = fs.readFileSync(fullPath, 'utf8');

    const titleMatch = html.match(/<title>([^<]+)<\/title>/);
    assert.ok(titleMatch, `${page.file}: должен быть <title>`);
    assert.ok(titleMatch[1].length >= 50 && titleMatch[1].length <= 60, `${page.file}: title длина ${titleMatch[1].length}`);

    const descMatch = html.match(/name="description"\s+content="([^"]+)"/);
    assert.ok(descMatch, `${page.file}: должен быть meta description`);
    assert.ok(descMatch[1].length >= 140 && descMatch[1].length <= 160, `${page.file}: description длина ${descMatch[1].length}`);

    const h1s = html.match(/<h1[\s>][\s\S]*?<\/h1>/g) || [];
    assert.equal(h1s.length, 1, `${page.file}: должен быть ровно один <h1>`);

    assert.ok(html.includes(`<link rel="canonical" href="${page.canonical}"`), `${page.file}: canonical ${page.canonical}`);
    assert.match(html, /GTM-TJKWP9MD/, `${page.file}: GTM`);
    assert.match(html, /1691984986055576/, `${page.file}: Meta Pixel`);

    const ldMatch = html.match(/<script type="application\/ld\+json" id="schema-jsonld">([\s\S]*?)<\/script>/);
    assert.ok(ldMatch, `${page.file}: JSON-LD`);
    assert.doesNotThrow(() => JSON.parse(ldMatch[1]), `${page.file}: валидный JSON-LD`);

    for (const pat of forbiddenSeo) {
      assert.equal(pat.test(html), false, `${page.file}: не должно содержать ${pat}`);
    }

    assert.equal(
      /<img[^>]+(?:aera-compact|aera-sense|aera-prox|filter-hepa)[^>]*alt=""/i.test(html),
      false,
      `${page.file}: у фото товаров не должно быть пустого alt=""`
    );

    // Проверка всех внутренних ссылок href="/..."
    const internalHrefs = [...html.matchAll(/href="(\/[^"#?]*)(?:[#?][^"]*)?"/g)].map((m) => m[1]);
    for (const rel of internalHrefs) {
      if (rel === '/') continue;
      const diskPath = path.join(__dirname, rel.replace(/^\/+/, ''));
      const resolved =
        fs.existsSync(diskPath) ||
        fs.existsSync(diskPath + '.html') ||
        fs.existsSync(path.join(diskPath, 'index.html'));
      assert.ok(resolved, `${page.file}: внутренняя ссылка ${rel} должна существовать`);
    }

    assert.ok(sitemapXml.includes(`<loc>${page.canonical}</loc>`), `sitemap.xml должен содержать ${page.canonical}`);
  }
});

test('API /api/aqi: корректно рассчитывает US AQI по EPA 2024 и агрегирует уличные датчики Бишкека', async () => {
  const aqiApi = require('./api/aqi.js');
  assert.equal(aqiApi.pm25ToUsAqi(0), 0);
  assert.equal(aqiApi.pm25ToUsAqi(9.0), 50);
  assert.equal(aqiApi.pm25ToUsAqi(14.2), 61);
  assert.equal(aqiApi.pm25ToUsAqi(35.4), 100);
  assert.equal(aqiApi.pm25ToUsAqi(55.4), 150);
  assert.equal(aqiApi.pm25ToUsAqi(125.4), 200);

  const mockRows = [
    {
      timestamp: '2026-11-26 21:40:00',
      sensor: { id: 101 },
      location: { indoor: 0 },
      sensordatavalues: [{ value_type: 'P2', value: '12.0' }, { value_type: 'P1', value: '20.0' }]
    },
    {
      timestamp: '2026-11-26 21:45:00',
      sensor: { id: 101 },
      location: { indoor: 0 },
      sensordatavalues: [{ value_type: 'P2', value: '20.0' }, { value_type: 'P1', value: '30.0' }]
    },
    {
      timestamp: '2026-11-26 21:44:00',
      sensor: { id: 202 },
      location: { indoor: 0 },
      sensordatavalues: [{ value_type: 'P2', value: '50.0' }, { value_type: 'P1', value: '60.0' }]
    },
    {
      timestamp: '2026-11-26 21:45:00',
      sensor: { id: 303 },
      location: { indoor: 1 },
      sensordatavalues: [{ value_type: 'P2', value: '500.0' }]
    }
  ];

  const scResult = await aqiApi.getBishkekAqi({
    waqiToken: '',
    fetchImpl: async () => ({ ok: true, json: async () => mockRows })
  });
  assert.equal(scResult.ok, true);
  assert.equal(scResult.source, 'Sensor.Community');
  assert.equal(scResult.stationCount, 2, 'Должен дедуплицировать по sensor.id и игнорировать indoor=1');
  assert.equal(scResult.current.pm2_5, 35.0);
  assert.equal(scResult.current.max_pm2_5, 50.0);
  assert.equal(scResult.current.us_aqi, 99);
  assert.equal(scResult.current.time, '2026-11-27T03:45');

  const nowMs = Date.parse('2026-11-26T22:00:00Z');
  const waqiResult = await aqiApi.getBishkekAqi({
    waqiToken: 'demo-test-token',
    nowMs,
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        status: 'ok',
        data: [
          { uid: -1, aqi: '11', station: { name: 'Юнусалиева', time: '2026-11-26T21:48:00Z' } },
          { uid: -2, aqi: '-', station: { name: 'Офлайн', time: '2026-11-26T21:49:00Z' } },
          { uid: -3, aqi: '19', station: { name: 'Кара-Балтинская', time: '2026-11-26T21:50:00Z' } },
          { uid: -4, aqi: '9', station: { name: 'Герцена', time: '2026-11-26T21:45:00Z' } },
          { uid: 11403, aqi: '80', station: { name: 'Stale 2025 Embassy', time: '2025-03-04T10:00:00Z' } }
        ]
      })
    })
  });
  assert.equal(waqiResult.ok, true);
  assert.equal(waqiResult.source, 'WAQI');
  assert.equal(waqiResult.stationCount, 3, 'Должен отбрасывать офлайн (-) и устаревшие станции старше 6 ч');
  assert.equal(waqiResult.current.us_aqi, 11);
  assert.equal(waqiResult.current.max_us_aqi, 19);
  assert.equal(waqiResult.current.max_station, 'Кара-Балтинская');
  assert.equal(waqiResult.current.time, '2026-11-27T03:50');
});

test('E2E в реальном браузере Chrome: референсная навигация, урезанные секции, 3-шаговый квиз, модалка, корзина, мобильная панель и проверка /saved-full/', async (t) => {
  const http = require('node:http');
  const { spawn } = require('node:child_process');

  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  if (!fs.existsSync(chromePath)) {
    t.skip('Chrome не найден');
    return;
  }

  // Запускаем локальный сервер с поддержкой корневой версии, /api/aqi и /saved-full/
  const server = http.createServer((req, res) => {
    const cleanUrl = (req.url || '/').split('?')[0];
    if (cleanUrl === '/api/aqi') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          ok: true,
          source: 'Sensor.Community',
          sourceUrl: 'https://maps.sensor.community/#12/42.8746/74.5698',
          stationCount: 4,
          current: {
            us_aqi: 74,
            pm2_5: 21.6,
            pm10: 34.2,
            min_pm2_5: 9.4,
            max_pm2_5: 44.8,
            max_us_aqi: 124,
            time: '2026-11-27T09:15'
          }
        })
      );
      return;
    }
    let relPath = cleanUrl === '/' ? 'index.html' : decodeURIComponent(cleanUrl).replace(/^\/+/, '');
    let filePath = path.join(__dirname, relPath);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath);
    const mime =
      ext === '.html'
        ? 'text/html; charset=utf-8'
        : ext === '.css'
        ? 'text/css; charset=utf-8'
        : ext === '.js'
        ? 'application/javascript; charset=utf-8'
        : ext === '.svg'
        ? 'image/svg+xml; charset=utf-8'
        : ext === '.png'
        ? 'image/png'
        : ext === '.webp'
        ? 'image/webp'
        : ext === '.json'
        ? 'application/json; charset=utf-8'
        : 'text/plain; charset=utf-8';
    res.writeHead(200, { 'Content-Type': mime });
    res.end(fs.readFileSync(filePath));
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const pageUrl = `${baseUrl}/?utm_source=meta_ads&utm_campaign=bishkek_air`;

  const userDataDir = path.join(require('node:os').tmpdir(), `aera-chrome-test-${Date.now()}`);
  const chromeProc = spawn(chromePath, [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    `--user-data-dir=${userDataDir}`,
    '--remote-debugging-port=0',
    'about:blank'
  ]);

  let wsEndpoint = null;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Таймаут запуска Chrome DevTools')), 8000);
    chromeProc.stderr.on('data', (chunk) => {
      const text = chunk.toString();
      const match = text.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) {
        wsEndpoint = match[1];
        clearTimeout(timer);
        resolve();
      }
    });
    chromeProc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

  try {
    const debugPort = new URL(wsEndpoint).port;
    const targetsRes = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
    const targets = await targetsRes.json();
    const pageTarget = targets.find((tg) => tg.type === 'page') || targets[0];

    const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve);
      ws.addEventListener('error', reject);
    });

    let msgId = 0;
    const sendCdp = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = ++msgId;
        const handler = (event) => {
          const data = JSON.parse(event.data);
          if (data.id === id) {
            ws.removeEventListener('message', handler);
            if (data.error) reject(new Error(data.error.message));
            else resolve(data.result);
          }
        };
        ws.addEventListener('message', handler);
        ws.send(JSON.stringify({ id, method, params }));
      });

    await sendCdp('Page.enable');
    await sendCdp('Runtime.enable');
    await sendCdp('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false
    });
    await sendCdp('Page.navigate', { url: pageUrl });

    for (let attempt = 0; attempt < 100; attempt++) {
      const readyCheck = await sendCdp('Runtime.evaluate', {
        returnByValue: true,
        expression: `Boolean(window.__aeraApp && document.querySelectorAll('[data-product]').length === 3 && document.getElementById('vb-result'))`
      }).catch(() => null);
      if (readyCheck && readyCheck.result && readyCheck.result.value === true) {
        break;
      }
      await new Promise((r) => setTimeout(r, 100));
    }

    const evalResult = await sendCdp('Runtime.evaluate', {
      awaitPromise: true,
      returnByValue: true,
      expression: `(async () => {
        const tgRequests = [];
        window.fetch = async (url, opts) => {
          tgRequests.push({ url, body: JSON.parse(opts.body) });
          return { ok: true, status: 200 };
        };
        const openedWa = [];
        window.open = (url) => { openedWa.push(url); };
        const fbqList = [];
        window.fbq = (...args) => { fbqList.push(args); };

        const navLinks = Array.from(document.querySelectorAll('header nav a'));
        const navTexts = navLinks.map(a => a.textContent.trim());
        const desktopDocScrollW = document.documentElement.scrollWidth;
        const desktopDocClientW = document.documentElement.clientWidth;
        const bodyBg = window.getComputedStyle(document.body).backgroundColor;
        const allAnchorsHrefs = Array.from(document.querySelectorAll('a[href]')).map(a => a.getAttribute('href') || '');
        const hasInvalidHref = allAnchorsHrefs.some(h => h.includes('about:invalid') || h.trim() === '');
        const phoneLinksHrefs = Array.from(document.querySelectorAll('[data-contact-phone]')).map(a => a.getAttribute('href'));
        const whatsappLinksHrefs = Array.from(document.querySelectorAll('[data-contact-whatsapp]')).map(a => a.getAttribute('href'));

        const imgs = Array.from(document.querySelectorAll('#top img, #vb-models img, #vb-result img'));
        imgs.forEach(img => { img.loading = 'eager'; });
        await new Promise(r => setTimeout(r, 300));
        const brokenImages = imgs.filter(img => !img.complete || img.naturalWidth === 0).map(img => img.getAttribute('src'));

        // Квиз на главной: AERA Sense -> compact -> bedroom -> base (3 990 сом, у Compact нет доп. фильтра в 1-й партии) -> Оформить заказ
        const initialTitle = document.getElementById('vb-result-title').textContent.trim();
        document.querySelector('input[name="vb-area"][value="compact"]').click();
        const stepAfterArea = document.getElementById('vb-step-label').textContent.trim();
        document.querySelector('input[name="vb-priority"][value="bedroom"]').click();
        const priceDefaultPlus = document.getElementById('vb-result-price').textContent.trim();

        document.getElementById('vb-result-order').click();
        const pDialogOpen = document.getElementById('vb-product').open;
        const pPhone = document.getElementById('vb-p-phone');
        pPhone.value = '0700445566';
        pPhone.dispatchEvent(new Event('input', { bubbles: true }));
        document.getElementById('vb-p-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        await new Promise(r => setTimeout(r, 60));
        const pSuccessVisible = !document.getElementById('vb-p-success').hidden;
        document.getElementById('vb-product').close();

        return {
          navTexts,
          desktopDocScrollW,
          desktopDocClientW,
          bodyBg,
          hasInvalidHref,
          phoneLinksHrefs,
          whatsappLinksHrefs,
          brokenImages,
          initialTitle,
          stepAfterArea,
          priceDefaultPlus,
          pDialogOpen,
          pSuccessVisible,
          tgRequests,
          openedWa,
          fbqList
        };
      })()`
    });

    if (evalResult.exceptionDetails) {
      throw new Error(
        `Ошибка в браузерном E2E сценарии главной: ${
          evalResult.exceptionDetails.exception?.description ||
          evalResult.exceptionDetails.text ||
          JSON.stringify(evalResult.exceptionDetails)
        }`
      );
    }

    const d = evalResult.result.value;
    assert.deepEqual(d.navTexts, ['Модели', 'Подбор', 'Фильтры', 'Доставка', 'Статьи']);
    assert.equal(d.desktopDocScrollW, d.desktopDocClientW, 'На десктопе 1280px не должно быть горизонтального скролла');
    assert.equal(d.bodyBg, 'rgb(255, 255, 255)');
    assert.deepEqual(d.brokenImages, [], `Все изображения главной должны загрузиться: ${JSON.stringify(d.brokenImages)}`);
    assert.equal(d.hasInvalidHref, false);
    assert.ok(d.phoneLinksHrefs.length >= 3);
    assert.ok(d.phoneLinksHrefs.every((h) => h === siteConfig.contacts.phoneHref));
    assert.ok(d.whatsappLinksHrefs.length >= 3);
    assert.ok(d.whatsappLinksHrefs.every((h) => h === siteConfig.contacts.whatsappHref));
    assert.match(d.initialTitle, /AERA Sense/);
    assert.match(d.stepAfterArea, /Вопрос 2 из 3/);
    assert.equal(d.priceDefaultPlus, '3 990 сом');
    assert.equal(d.pDialogOpen, true);
    assert.equal(d.pSuccessVisible, true);
    assert.equal(d.tgRequests.length, 1);
    assert.equal(d.tgRequests[0].body.utm.utm_source, 'meta_ads');
    assert.ok(d.openedWa[0].startsWith('https://wa.me/996706152244?text='));
    assert.equal(d.fbqList.length, 2);
    assert.equal(d.fbqList[0][0], 'track');
    assert.equal(d.fbqList[0][1], 'ViewContent');
    assert.deepEqual(d.fbqList[0][2], {
      content_ids: ['AR-6614'],
      content_name: 'AERA Compact',
      content_type: 'product',
      value: app.convertKgsToMetaUsd(3990),
      currency: 'USD',
      kgs_value: 3990
    });
    assert.equal(d.fbqList[1][0], 'track');
    assert.equal(d.fbqList[1][1], 'Lead');
    assert.deepEqual(d.fbqList[1][2], {
      value: app.convertKgsToMetaUsd(3990),
      currency: 'USD',
      kgs_value: 3990,
      content_name: 'AERA Compact'
    });

    // Проверка корневого /quiz.html и мобильной ширины 360x640
    await sendCdp('Emulation.setDeviceMetricsOverride', {
      width: 360,
      height: 640,
      deviceScaleFactor: 2,
      mobile: true
    });
    await new Promise((r) => setTimeout(r, 200));
    const rootMobile = await sendCdp('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => ({
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth,
        barHeight: Math.round(document.getElementById('vb-mobile-bar').getBoundingClientRect().height)
      }))()`
    });
    assert.equal(rootMobile.result.value.scrollW, rootMobile.result.value.clientW);
    assert.ok(rootMobile.result.value.barHeight >= 56);

    await sendCdp('Page.navigate', { url: `${baseUrl}/quiz.html?utm_source=meta_ads` });
    for (let attempt = 0; attempt < 100; attempt++) {
      const ready = await sendCdp('Runtime.evaluate', {
        returnByValue: true,
        expression: `Boolean(window.__aeraApp && document.getElementById('vb-step-label'))`
      }).catch(() => null);
      if (ready && ready.result && ready.result.value === true) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    const rootQuizEval = await sendCdp('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => ({
        stepText: document.getElementById('vb-step-label').textContent.trim(),
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth
      }))()`
    });
    assert.equal(rootQuizEval.result.value.stepText, 'Вопрос 1 из 3');
    assert.equal(rootQuizEval.result.value.scrollW, rootQuizEval.result.value.clientW);

    // 6. Проверяем live AQI функцию и прямую ссылку на карточку товара (?model=prox&pkg=plus)
    await sendCdp('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false
    });
    await sendCdp('Page.navigate', { url: `${baseUrl}/?model=prox&pkg=plus&utm_source=ig_ads` });
    for (let attempt = 0; attempt < 100; attempt++) {
      const ready = await sendCdp('Runtime.evaluate', {
        returnByValue: true,
        expression: `Boolean(window.__aeraApp && document.getElementById('vb-product')?.open)`
      }).catch(() => null);
      if (ready && ready.result && ready.result.value === true) break;
      await new Promise((r) => setTimeout(r, 100));
    }

    const deepEval = await sendCdp('Runtime.evaluate', {
      awaitPromise: true,
      returnByValue: true,
      expression: `(async () => {
        const modal = document.getElementById('vb-product');
        const deepModalOpen = Boolean(modal && modal.open);
        const deepTitle = document.getElementById('vb-p-title').textContent.trim();
        const deepPrice = document.getElementById('vb-p-price').textContent.trim();
        const modelLinks = Array.from(document.querySelectorAll('#vb-models a.link[href]')).map(a => a.getAttribute('href'));
        modal.close();

        await window.__aeraApp.fetchLiveAirQuality(async () => ({
          ok: true,
          json: async () => ({
            current: { time: '2026-11-25T16:00', pm2_5: 89.4, pm10: 112.0, us_aqi: 168 }
          })
        }));

        return {
          deepModalOpen,
          deepTitle,
          deepPrice,
          modelLinks,
          aqiStatus: document.getElementById('vb-aqi-status').textContent.trim(),
          aqiLevel: document.getElementById('vb-aqi-level').textContent.trim()
        };
      })()`
    });
    const dp = deepEval.result.value;
    assert.equal(dp.deepModalOpen, true);
    assert.match(dp.deepTitle, /AERA Pro X/);
    assert.equal(dp.deepPrice, '8 780 сом');
    assert.ok(dp.modelLinks.includes('/compact'));
    assert.ok(dp.modelLinks.includes('/sense'));
    assert.ok(dp.modelLinks.includes('/pro-x'));
    assert.match(dp.aqiStatus, /AQI 168/);
    assert.match(dp.aqiStatus, /89\.4 мкг\/м³/);
    assert.equal(dp.aqiLevel, 'Высокий уровень');

    ws.close();
  } finally {
    chromeProc.kill();
    server.close();
  }
});

