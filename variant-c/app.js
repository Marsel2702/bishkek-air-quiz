/**
 * AERA Бишкек — вариант C: короткая страница для трафика из Instagram.
 * Данные (цены, модели, контакты) берутся из общего /siteConfig.js.
 * Чистые функции экспортируются для тестов: tests/variant-c.test.js
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(require('../siteConfig.js'));
  } else {
    root.AeraVariantC = factory(root.siteConfig || root.SITE_CONFIG || {});
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (config) {
  'use strict';

  const cfg = config || {};
  const VARIANT = 'C';
  const UTC_OFFSET_HOURS = 6; // Бишкек, без перехода на летнее время
  const ORDER_TIMEOUT_MS = 9000;
  const STORAGE = { profile: 'aera_vc_profile_v1', attribution: 'aera_vc_attribution_v1' };
  const NBSP = ' ';

  // Короткие подписи моделей (как в варианте B)
  const MODEL_COPY = {
    compact: { forWhom: 'Для спальни и детской', sensor: 'Нет' },
    sense: { forWhom: 'Для гостиной или однокомнатной квартиры', sensor: 'Есть, LCD-экран' },
    prox: { forWhom: 'Для зала, студии и частного дома', sensor: 'Есть, OLED-экран' }
  };

  const WEBP_SOURCES = new Set([
    '/assets/hero-room.png',
    '/assets/aera-compact-main.png',
    '/assets/aera-sense-main.png',
    '/assets/aera-prox-main.png',
    '/assets/aera-prox-top.png',
    '/assets/aera-sense-smooth.png'
  ]);
  const PHOTO_SOURCES = new Set(['/assets/hero-room.png']);
  const ATTRIBUTION_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid', 'ttclid'];

  // ---------------------------------------------------------------------------
  // Форматирование
  // ---------------------------------------------------------------------------

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatNumber(num) {
    return String(Math.round(Number(num) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  }

  function formatPrice(num) {
    return formatNumber(num) + NBSP + (cfg.currencySymbol || 'сом');
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function bishkekClock(date = new Date()) {
    const t = new Date(date.getTime() + UTC_OFFSET_HOURS * 3600 * 1000);
    return { hour: t.getUTCHours(), minute: t.getUTCMinutes(), day: t.getUTCDate(), month: t.getUTCMonth() + 1 };
  }

  // ---------------------------------------------------------------------------
  // Телефон Кыргызстана: +996 (XXX) XX-XX-XX
  // ---------------------------------------------------------------------------

  /**
   * { digits, foreign, overflow }: foreign — номер другой страны (+7…),
   * overflow — больше 9 цифр (например, «8 555 123 456»).
   * Повторный «996» срезается: вставка «+996 700…» в поле с уже подставленным «+996 (» не портит номер.
   */
  function parsePhone(raw) {
    const text = String(raw ?? '').trim();
    let digits = text.replace(/\D/g, '');
    let foreign = false;
    if (text.startsWith('+')) {
      if (digits.startsWith('996')) digits = digits.slice(3);
      else if ('996'.startsWith(digits)) digits = '';
      else foreign = true;
    } else if (digits.length >= 12 && digits.startsWith('996')) {
      digits = digits.slice(3);
    }
    while (digits.length >= 12 && digits.startsWith('996')) digits = digits.slice(3);
    digits = digits.replace(/^0+/, '');
    return { digits: digits.slice(0, 9), foreign, overflow: digits.length > 9 };
  }

  function extractSubscriberDigits(raw) {
    return parsePhone(raw).digits;
  }

  function formatPhoneDigits(digits) {
    if (!digits) return '';
    let out = '+996 (' + digits.slice(0, 3);
    if (digits.length > 3) out += ') ' + digits.slice(3, 5);
    if (digits.length > 5) out += '-' + digits.slice(5, 7);
    if (digits.length > 7) out += '-' + digits.slice(7, 9);
    return out;
  }

  function formatPhone(raw) {
    return formatPhoneDigits(extractSubscriberDigits(raw));
  }

  /** Новое значение поля после ввода; Backspace по «)» или «-» стирает и цифру перед ним */
  function nextPhoneValue(prevValue, rawValue, isDeletion) {
    const next = parsePhone(rawValue);
    const prev = parsePhone(prevValue);
    if (next.foreign) return String(rawValue).slice(0, 24);
    if (next.overflow) {
      const typedExtraDigit = prev.digits.length === 9 && !prev.overflow && !prev.foreign;
      return typedExtraDigit ? formatPhoneDigits(prev.digits) : String(rawValue).slice(0, 24);
    }
    let digits = next.digits;
    if (isDeletion && digits === prev.digits && digits.length > 0 && rawValue !== prevValue) {
      digits = digits.slice(0, -1);
    }
    if (!digits && !isDeletion && /^\+996/.test(String(rawValue).trim())) return '+996 (';
    return formatPhoneDigits(digits);
  }

  function isValidPhone(raw) {
    const p = parsePhone(raw);
    return !p.foreign && !p.overflow && p.digits.length === 9 && /^[1-9]/.test(p.digits);
  }

  function detectOperator(raw) {
    const code = extractSubscriberDigits(raw).slice(0, 3);
    if (code.length < 3) return null;
    const op = (cfg.kyrgyzOperators || []).find((o) => (o.codes || o.prefixes || []).includes(code));
    return { name: op ? op.name : null, code };
  }

  /** Подсказка под полем: { state: 'empty' | 'typing' | 'ok' | 'warn' | 'error', text } */
  function phoneStatus(raw, { strict = false } = {}) {
    const p = parsePhone(raw);
    if (p.foreign) return { state: 'error', text: 'Нужен номер Кыргызстана: +996 и 9 цифр' };
    if (p.overflow) return { state: 'error', text: 'Лишние цифры: нужно 9 цифр после +996, без 8 и 0 в начале' };
    if (!p.digits) {
      return strict ? { state: 'error', text: 'Введите номер телефона' } : { state: 'empty', text: '' };
    }
    if (p.digits.length < 9 || !/^[1-9]/.test(p.digits)) {
      return strict
        ? { state: 'error', text: 'Нужно 9 цифр после +996, например +996 (555) 12-34-56' }
        : { state: 'typing', text: '' };
    }
    const op = detectOperator(raw);
    if (op && op.name) return { state: 'ok', text: op.name };
    return { state: 'warn', text: `Проверьте код оператора: ${p.digits.slice(0, 3)}` };
  }

  // ---------------------------------------------------------------------------
  // Модели и заказ
  // ---------------------------------------------------------------------------

  function getModels() {
    return Array.isArray(cfg.models) ? cfg.models : [];
  }

  function getModel(modelId) {
    const models = getModels();
    return models.find((m) => m.id === modelId) || models.find((m) => m.isHit) || models[0] || null;
  }

  function getPackage(model, packageId) {
    if (!model || !model.packages) return null;
    return model.packages[packageId] || model.packages.base;
  }

  function priceRange() {
    const prices = getModels().map((m) => Number(m.price) || 0).filter(Boolean);
    return prices.length ? { min: Math.min(...prices), max: Math.max(...prices) } : null;
  }

  function computeOrder({ modelId, packageId = 'base' } = {}) {
    const model = getModel(modelId);
    const pkg = getPackage(model, packageId);
    if (!model || !pkg) return null;
    return {
      model,
      pkg,
      packageId: pkg.id,
      packageLabel: pkg.id === 'plus' ? 'с запасным фильтром' : 'базовый',
      total: Number(pkg.price) || 0
    };
  }

  function generateOrderId(date = new Date(), rnd = Math.random) {
    const t = bishkekClock(date);
    return `C${pad2(t.day)}${pad2(t.month)}-${Math.floor(rnd() * 9000) + 1000}`;
  }

  function describeOrder(order) {
    return `${order.model.name}, комплект ${order.packageLabel}`;
  }

  /** lead: { id, phone, name, order, attribution, source, date } */
  function buildLeadMessage(lead) {
    const o = lead.order;
    const t = bishkekClock(lead.date || new Date());
    const attr = Object.entries(lead.attribution || {});
    const lines = [
      `<b>Заказ с сайта, вариант ${VARIANT}</b>`,
      `<b>№:</b> ${escapeHtml(lead.id)}`,
      `<b>Телефон:</b> ${escapeHtml(lead.phone)}`
    ];
    if (lead.name) lines.push(`<b>Имя:</b> ${escapeHtml(lead.name)}`);
    lines.push(
      `<b>Товар:</b> ${escapeHtml(`${o.model.name} (${o.model.sku}), комплект ${o.packageLabel}`)}`,
      `<b>Сумма:</b> ${escapeHtml(formatPrice(o.total))}`,
      `<b>Кнопка:</b> ${escapeHtml(lead.source || '—')}`,
      `<b>Источник:</b> ${attr.length ? attr.map(([k, v]) => `${escapeHtml(k)}=${escapeHtml(v)}`).join(', ') : 'прямой заход'}`,
      `<b>Время (Бишкек):</b> ${pad2(t.day)}.${pad2(t.month)} ${pad2(t.hour)}:${pad2(t.minute)}`
    );
    return lines.join('\n');
  }

  function buildWhatsAppText(lead) {
    const parts = [
      `Здравствуйте! Хочу заказать ${describeOrder(lead.order)}, ${formatPrice(lead.order.total)}.`,
      `Мой номер: ${lead.phone}.`
    ];
    if (lead.name) parts.push(`Имя: ${lead.name}.`);
    parts.push(`Заказ №${lead.id}.`);
    return parts.join(' ');
  }

  function whatsappNumber() {
    const num = (cfg.contacts && cfg.contacts.whatsappNumber) || cfg.WHATSAPP_NUMBER || '996706152244';
    return String(num).replace(/\D/g, '');
  }

  function buildWhatsAppUrl(text) {
    const clean = String(text || '').trim();
    return `https://wa.me/${whatsappNumber()}${clean ? `?text=${encodeURIComponent(clean)}` : ''}`;
  }

  async function fetchWithTimeout(url, options, timeoutMs, fetchImpl) {
    const fn = fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
    if (!fn) throw new Error('fetch is not available');
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      return await fn(url, controller ? { ...options, signal: controller.signal } : options);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /** POST на /api/order. Один повтор при обрыве сети или ответе 5xx. Возвращает { ok, status, attempts } */
  async function sendLead(lead, { fetchImpl, retries = 1, retryDelayMs = 1200 } = {}) {
    const body = JSON.stringify({
      text: buildLeadMessage(lead),
      phone: lead.phone,
      order_id: lead.id,
      variant: VARIANT,
      customer_name: lead.name || '',
      model: lead.order.model.id,
      package: lead.order.packageId,
      total_amount: lead.order.total,
      currency: 'KGS',
      utm: lead.attribution || {}
    });
    let attempts = 0;
    let status = 0;
    while (attempts <= retries) {
      attempts += 1;
      try {
        const res = await fetchWithTimeout(
          cfg.ORDER_ENDPOINT || '/api/order',
          { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true },
          ORDER_TIMEOUT_MS,
          fetchImpl
        );
        status = res ? res.status : 0;
        if (res && res.ok) return { ok: true, status, attempts };
        if (status >= 400 && status < 500) break;
      } catch (_err) {
        status = 0;
      }
      if (attempts <= retries) await new Promise((r) => setTimeout(r, retryDelayMs));
    }
    return { ok: false, status, attempts };
  }

  // ---------------------------------------------------------------------------
  // Атрибуция и аналитика
  // ---------------------------------------------------------------------------

  function readAttribution(search, storage) {
    const params = new URLSearchParams(search || '');
    const fromUrl = {};
    ATTRIBUTION_KEYS.forEach((key) => {
      const value = params.get(key);
      if (value) fromUrl[key] = value.slice(0, 120);
    });
    if (Object.keys(fromUrl).length) {
      try {
        if (storage) storage.setItem(STORAGE.attribution, JSON.stringify(fromUrl));
      } catch (_err) {
        /* приватный режим */
      }
      return fromUrl;
    }
    try {
      const saved = storage && JSON.parse(storage.getItem(STORAGE.attribution) || 'null');
      if (saved && typeof saved === 'object') return saved;
    } catch (_err) {
      /* повреждённые данные */
    }
    return {};
  }

  const FB_STANDARD = new Set(['ViewContent', 'InitiateCheckout', 'Lead', 'Contact']);

  function track(eventName, params = {}, eventId) {
    if (typeof window === 'undefined') return;
    const payload = { ...params, variant: VARIANT };
    try {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ event: 'aera_' + eventName, ...payload, ...(eventId ? { event_id: eventId } : {}) });
      if (typeof window.fbq === 'function') {
        const method = FB_STANDARD.has(eventName) ? 'track' : 'trackCustom';
        if (eventId) window.fbq(method, eventName, payload, { eventID: eventId });
        else window.fbq(method, eventName, payload);
      }
    } catch (_err) {
      /* блокировщики рекламы не должны ломать страницу */
    }
  }

  /** Подключает Meta Pixel, только если в siteConfig указан настоящий числовой ID */
  function loadMetaPixel(pixelId, doc) {
    if (typeof window === 'undefined' || !doc || !/^\d{8,20}$/.test(String(pixelId || ''))) return false;
    const queued = Array.isArray(window.__fbqEvents) ? window.__fbqEvents.slice() : [];
    const fbq = function () {
      fbq.callMethod ? fbq.callMethod.apply(fbq, arguments) : fbq.queue.push(arguments);
    };
    fbq.push = fbq;
    fbq.loaded = true;
    fbq.version = '2.0';
    fbq.queue = [];
    window.fbq = fbq;
    window._fbq = fbq;
    const script = doc.createElement('script');
    script.async = true;
    script.src = 'https://connect.facebook.net/en_US/fbevents.js';
    doc.head.appendChild(script);
    fbq('init', String(pixelId));
    fbq('track', 'PageView');
    queued.forEach((args) => fbq.apply(null, args));
    return true;
  }

  // ---------------------------------------------------------------------------
  // Разметка
  // ---------------------------------------------------------------------------

  function pictureHtml(src, alt, attrs, className = '') {
    const clean = src || '/assets/purifier-sense.svg';
    const classes = [className, PHOTO_SOURCES.has(clean) ? 'is-photo' : ''].filter(Boolean).join(' ');
    const cls = classes ? ` class="${classes}"` : '';
    const img = `<img src="${escapeHtml(clean)}" alt="${escapeHtml(alt || '')}"${cls} ${attrs || 'loading="lazy" decoding="async"'} />`;
    if (!WEBP_SOURCES.has(clean)) return img;
    return `<picture><source type="image/webp" srcset="${escapeHtml(clean.replace(/\.png$/i, '.webp'))}" />${img}</picture>`;
  }

  function modelCardHtml(model) {
    const copy = MODEL_COPY[model.id] || {};
    const id = escapeHtml(model.id);
    const plus = getPackage(model, 'plus');
    return `
      <article class="model" id="model-${id}">
        <button type="button" class="model-photo" data-details="${id}" aria-label="${escapeHtml(model.name)}: фото и характеристики">
          ${pictureHtml(model.image, model.name, 'width="600" height="600" loading="lazy" decoding="async"')}
        </button>
        <div class="model-head">
          <h3>${escapeHtml(model.name)}</h3>
          <span class="model-area">${escapeHtml(String(model.areaLabel || '').replace(/^До/, 'до'))}</span>
        </div>
        <p class="model-for">${escapeHtml(copy.forWhom || '')}</p>
        <dl class="model-specs">
          <div><dt>Производительность</dt><dd>${escapeHtml(String(model.cadr))} м³/ч</dd></div>
          <div><dt>Шум в ночном режиме</dt><dd>${escapeHtml(String(model.noiseDb))} дБ</dd></div>
          <div><dt>Датчик PM2.5</dt><dd>${escapeHtml(copy.sensor || '—')}</dd></div>
        </dl>
        <div class="model-buy">
          <p class="model-price">${formatPrice(model.price)}</p>
          ${plus ? `<p class="model-plus">С запасным фильтром — ${formatPrice(plus.price)}</p>` : ''}
          <div class="model-actions">
            <button type="button" class="btn btn-primary" data-order-model="${id}">Заказать</button>
            <button type="button" class="link-btn" data-details="${id}">Характеристики</button>
          </div>
        </div>
      </article>`;
  }

  function resultHtml({ ok, lead, whatsappUrl, phoneHref, phoneDisplay }) {
    const summary = `${escapeHtml(describeOrder(lead.order))}, <strong>${escapeHtml(formatPrice(lead.order.total))}</strong>`;
    if (ok) {
      return `
        <div class="result">
          <h3>Заказ принят</h3>
          <p>Номер заказа ${escapeHtml(lead.id)}. Мы позвоним на ${escapeHtml(lead.phone)}, чтобы подтвердить заказ. Звонки с 09:00 до 21:00.</p>
          <div class="result-summary">${summary}. Оплата курьеру после проверки.</div>
          <div class="result-actions">
            <button type="button" class="btn btn-primary" data-close-dialog>Готово</button>
            <a class="btn btn-outline" href="${escapeHtml(whatsappUrl)}" target="_blank" rel="noopener" data-track="Contact" data-track-channel="whatsapp-after-order">Написать в WhatsApp</a>
          </div>
        </div>`;
    }
    return `
      <div class="result">
        <h3>Заказ не отправился</h3>
        <p>Отправьте его нам в WhatsApp: текст заказа уже готов, останется нажать «Отправить». Или позвоните.</p>
        <div class="result-summary">${summary}</div>
        <div class="result-actions">
          <a class="btn btn-primary" href="${escapeHtml(whatsappUrl)}" target="_blank" rel="noopener" data-track="Contact" data-track-channel="whatsapp-fallback">Отправить в WhatsApp</a>
          <a class="btn btn-outline" href="${escapeHtml(phoneHref)}" data-track="Contact" data-track-channel="phone-fallback">Позвонить ${escapeHtml(phoneDisplay)}</a>
          <button type="button" class="link-btn" data-retry-lead>Попробовать отправить ещё раз</button>
        </div>
      </div>`;
  }

  // ---------------------------------------------------------------------------
  // Диалоги
  // ---------------------------------------------------------------------------

  function attachLightDismiss(dialog) {
    if (!dialog || typeof HTMLDialogElement === 'undefined' || 'closedBy' in HTMLDialogElement.prototype) return;
    let downOutside = false;
    const outside = (e) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    dialog.addEventListener('pointerdown', (e) => {
      downOutside = e.target === dialog && outside(e);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (downOutside && e.target === dialog && outside(e)) dialog.close();
      downOutside = false;
    });
  }

  function showDialog(dialog) {
    if (!dialog || dialog.open) return;
    try {
      dialog.showModal();
    } catch (_err) {
      dialog.setAttribute('open', '');
    }
  }

  function hideDialog(dialog) {
    if (!dialog) return;
    if (typeof dialog.close === 'function' && dialog.open) dialog.close();
    else dialog.removeAttribute('open');
  }

  // ---------------------------------------------------------------------------
  // Страница
  // ---------------------------------------------------------------------------

  function safeStorage(kind) {
    try {
      const store = window[kind];
      store.setItem('__aera_probe__', '1');
      store.removeItem('__aera_probe__');
      return store;
    } catch (_err) {
      return null;
    }
  }

  function initVariant(doc) {
    if (!doc || !doc.getElementById('vc-models')) return null;
    const $ = (id) => doc.getElementById(id);
    const local = safeStorage('localStorage');
    const contacts = cfg.contacts || {};
    const phoneHref = contacts.phoneHref || cfg.PHONE_HREF || 'tel:+996706152244';
    const phoneDisplay = contacts.phoneDisplay || cfg.PHONE_DISPLAY || '+996 (706) 15-22-44';
    const attribution = readAttribution(window.location.search, safeStorage('sessionStorage'));

    let profile = { name: '', phone: '' };
    try {
      const saved = JSON.parse((local && local.getItem(STORAGE.profile)) || 'null');
      if (saved) profile = { name: String(saved.name || '').slice(0, 60), phone: formatPhone(saved.phone) };
    } catch (_err) {
      /* повреждённые данные */
    }

    const state = { modelId: 'sense', packageId: 'base', source: 'page', productId: 'sense', gallery: 0, sending: false, pending: null };

    loadMetaPixel(cfg.META_PIXEL_ID, doc);

    // Контакты и цены из siteConfig
    const quickText = cfg.quickWhatsAppMessage || 'Здравствуйте! Помогите, пожалуйста, подобрать очиститель AERA';
    doc.querySelectorAll('[data-contact-phone]').forEach((el) => el.setAttribute('href', phoneHref));
    doc.querySelectorAll('[data-contact-phone-text]').forEach((el) => {
      el.textContent = phoneDisplay;
    });
    doc.querySelectorAll('[data-contact-whatsapp]').forEach((el) => el.setAttribute('href', buildWhatsAppUrl(quickText)));
    doc.querySelectorAll('[data-contact-hours]').forEach((el) => {
      el.textContent = contacts.workHours || 'Ежедневно 09:00 — 21:00';
    });

    const range = priceRange();
    if (range) $('vc-price-range').textContent = `${formatNumber(range.min)} – ${formatPrice(range.max)}`;
    const fc = cfg.filterCartridge || {};
    const prices = { 'filter-standalone': fc.standalonePrice || 1290, 'filter-bundle': fc.bundlePrice || 690 };
    doc.querySelectorAll('[data-price]').forEach((el) => {
      const v = prices[el.getAttribute('data-price')];
      if (v) el.textContent = formatPrice(v);
    });
    $('vc-plus-sub').textContent = `Второй фильтр на следующий сезон за ${formatPrice(prices['filter-bundle'])} вместо ${formatPrice(prices['filter-standalone'])}`;

    // Каталог
    $('vc-models').innerHTML = getModels().map(modelCardHtml).join('');
    $('vc-order-models').innerHTML = getModels()
      .map(
        (m) => `
        <label class="choice choice--model">
          <input type="radio" name="model" value="${escapeHtml(m.id)}" />
          ${pictureHtml(m.image, '', 'width="48" height="48" loading="lazy" decoding="async"', 'choice-thumb')}
          <span class="choice-text">
            <span class="choice-title">${escapeHtml(m.name.replace(/^AERA\s+/, ''))}</span>
            <span class="choice-sub">${escapeHtml(m.areaLabel || '')}</span>
          </span>
          <span class="choice-price">${formatPrice(m.price)}</span>
        </label>`
      )
      .join('');

    // Характеристики
    function renderProduct() {
      const model = getModel(state.productId);
      const copy = MODEL_COPY[model.id] || {};
      // Старая SVG-заглушка фильтра обещает неподтверждённый процент очистки, поэтому здесь только фото
      const photos = (model.gallery || []).filter((g) => g && g.src && !/\.svg$/.test(g.src));
      const gallery = photos.length ? photos : [{ src: model.image, alt: model.name }];
      const idx = Math.min(state.gallery, gallery.length - 1);
      $('vc-p-title').textContent = model.name;
      $('vc-p-area').textContent = `${model.areaLabel || ''}. ${copy.forWhom || ''}`;
      $('vc-p-price').textContent = formatPrice(model.price);
      $('vc-p-media').innerHTML = pictureHtml(gallery[idx].src, gallery[idx].alt || model.name, 'width="600" height="600" decoding="async"');
      $('vc-p-thumbs').innerHTML = gallery
        .map(
          (g, i) =>
            `<button type="button" class="thumb" data-thumb="${i}" aria-pressed="${i === idx}" aria-label="Фото ${i + 1}">${pictureHtml(g.src, '', 'width="120" height="120" loading="lazy" decoding="async"')}</button>`
        )
        .join('');
      const rows = [
        ['Площадь', model.areaLabel],
        ['Производительность', `${model.cadr} м³/ч`],
        ['Шум в ночном режиме', `${model.noiseDb} дБ`],
        ['Мощность', `${model.powerW} Вт`],
        ['Размеры', model.dimensions],
        ['Вес', model.weight],
        ['Экран и датчики', model.specs && model.specs.display],
        ['Артикул', model.sku]
      ].filter(([, v]) => v);
      $('vc-p-specs').innerHTML = rows.map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`).join('');
      $('vc-p-order').setAttribute('data-order-model', model.id);
    }

    function openProduct(modelId) {
      const model = getModel(modelId);
      if (!model) return;
      state.productId = model.id;
      state.gallery = 0;
      renderProduct();
      showDialog($('vc-product'));
      track('ViewContent', { content_ids: [model.sku], content_name: model.name, value: model.price, currency: 'KGS' });
    }

    // Заказ
    function renderOrder() {
      const o = computeOrder(state);
      const form = $('vc-order-form');
      const plusPkg = o.model.packages && o.model.packages.plus;
      if (!plusPkg && state.packageId === 'plus') {
        state.packageId = 'base';
      }
      const synced = computeOrder(state);
      form.querySelectorAll('input[name="model"]').forEach((i) => {
        i.checked = i.value === synced.model.id;
      });
      form.querySelectorAll('input[name="package"]').forEach((i) => {
        i.checked = i.value === synced.packageId;
      });
      form.querySelector('[data-pkg-price="base"]').textContent = formatPrice(getPackage(synced.model, 'base').price);
      const plusChoice = $('vc-plus-choice');
      if (plusChoice) plusChoice.hidden = !plusPkg;
      if (plusPkg) {
        form.querySelector('[data-pkg-price="plus"]').textContent = formatPrice(plusPkg.price);
        const fc = cfg.filterCartridge || {};
        const extra = plusPkg.extraFilterPrice || fc.bundlePrice || 690;
        const oldExtra = plusPkg.extraFilterOldPrice || fc.standalonePrice || 1290;
        $('vc-plus-sub').textContent = `Второй фильтр на следующий сезон за ${formatPrice(extra)} вместо ${formatPrice(oldExtra)}`;
      }
      $('vc-order-total').textContent = formatPrice(synced.total);
    }

    function openOrder({ modelId, packageId, source } = {}) {
      state.modelId = getModel(modelId || state.modelId).id;
      if (packageId) state.packageId = packageId === 'plus' ? 'plus' : 'base';
      state.source = source || 'page';
      $('vc-order-form').hidden = false;
      $('vc-order-result').hidden = true;
      const phone = $('vc-o-phone');
      if (!phone.value && profile.phone) {
        phone.value = profile.phone;
        phone.__prev = profile.phone;
      }
      if (!$('vc-o-name').value && profile.name) $('vc-o-name').value = profile.name;
      renderOrder();
      hideDialog($('vc-product'));
      showDialog($('vc-order'));
      const o = computeOrder(state);
      track('InitiateCheckout', { content_ids: [o.model.sku], content_name: o.model.name, value: o.total, currency: 'KGS', source: state.source });
    }

    // Телефон
    function showPhoneStatus(input, strict) {
      const msg = input.closest('.field').querySelector('[data-phone-msg]');
      const status = phoneStatus(input.value, { strict });
      if (status.state === 'error') input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
      msg.textContent = status.text;
      msg.classList.toggle('is-error', status.state === 'error');
      return status;
    }

    const phoneInput = $('vc-o-phone');
    phoneInput.__prev = '';
    phoneInput.addEventListener('focus', () => {
      if (!phoneInput.value) {
        phoneInput.value = '+996 (';
        phoneInput.__prev = phoneInput.value;
      }
    });
    phoneInput.addEventListener('input', (e) => {
      const next = nextPhoneValue(phoneInput.__prev || '', phoneInput.value, String(e.inputType || '').startsWith('delete'));
      phoneInput.value = next;
      phoneInput.__prev = next;
      showPhoneStatus(phoneInput, false);
    });
    phoneInput.addEventListener('blur', () => {
      if (!extractSubscriberDigits(phoneInput.value) && !parsePhone(phoneInput.value).foreign) {
        phoneInput.value = '';
        phoneInput.__prev = '';
        showPhoneStatus(phoneInput, false);
      } else {
        showPhoneStatus(phoneInput, true);
      }
    });

    // Отправка
    async function deliver(lead) {
      const res = await sendLead(lead);
      const result = $('vc-order-result');
      $('vc-order-form').hidden = true;
      result.innerHTML = resultHtml({ ok: res.ok, lead, whatsappUrl: buildWhatsAppUrl(buildWhatsAppText(lead)), phoneHref, phoneDisplay });
      result.hidden = false;
      result.focus();
      state.pending = res.ok ? null : lead;
      if (res.ok) {
        // Lead — только когда заявка дошла, иначе реклама учится на потерянных заказах
        track('Lead', { content_ids: [lead.order.model.sku], content_name: lead.order.model.name, value: lead.order.total, currency: 'KGS' }, lead.id);
      } else {
        track('LeadDeliveryFailed', { status: res.status });
      }
    }

    $('vc-order-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (state.sending) return;
      if (showPhoneStatus(phoneInput, true).state === 'error') {
        phoneInput.focus();
        return;
      }
      const name = $('vc-o-name').value.trim().slice(0, 60);
      const lead = {
        id: generateOrderId(),
        phone: formatPhone(phoneInput.value),
        name,
        order: computeOrder(state),
        attribution,
        source: state.source,
        date: new Date()
      };
      profile = { name, phone: lead.phone };
      try {
        if (local) local.setItem(STORAGE.profile, JSON.stringify(profile));
      } catch (_err) {
        /* нет места */
      }

      // Ловушка для ботов: скрытое поле заполнено — ничего не отправляем
      if ($('vc-o-company').value) {
        $('vc-order-form').hidden = true;
        $('vc-order-result').innerHTML = resultHtml({ ok: true, lead, whatsappUrl: buildWhatsAppUrl(''), phoneHref, phoneDisplay });
        $('vc-order-result').hidden = false;
        return;
      }

      const btn = $('vc-order-submit');
      state.sending = true;
      btn.setAttribute('aria-busy', 'true');
      btn.textContent = 'Отправляем…';
      try {
        await deliver(lead);
      } finally {
        state.sending = false;
        btn.removeAttribute('aria-busy');
        btn.textContent = 'Оформить заказ';
      }
    });

    $('vc-order-form').addEventListener('change', (e) => {
      if (e.target.name === 'model') state.modelId = e.target.value;
      if (e.target.name === 'package') state.packageId = e.target.value === 'plus' ? 'plus' : 'base';
      renderOrder();
    });

    // Общие клики
    doc.addEventListener('click', async (e) => {
      const t = e.target instanceof Element ? e.target : null;
      if (!t) return;
      const tracked = t.closest('[data-track]');
      if (tracked) track(tracked.getAttribute('data-track'), { channel: tracked.getAttribute('data-track-channel') || '' });

      const orderBtn = t.closest('[data-order-model]');
      if (orderBtn) return openOrder({ modelId: orderBtn.getAttribute('data-order-model'), source: orderBtn.id || 'model-card' });
      const openBtn = t.closest('[data-open-order]');
      if (openBtn) return openOrder({ source: openBtn.getAttribute('data-order-source') || 'page' });
      const details = t.closest('[data-details]');
      if (details) return openProduct(details.getAttribute('data-details'));
      const thumb = t.closest('[data-thumb]');
      if (thumb) {
        state.gallery = Number(thumb.getAttribute('data-thumb')) || 0;
        return renderProduct();
      }
      if (t.closest('[data-close-dialog]')) return hideDialog(t.closest('dialog'));
      const retry = t.closest('[data-retry-lead]');
      if (retry && state.pending && !state.sending) {
        state.sending = true;
        retry.disabled = true;
        retry.textContent = 'Отправляем…';
        try {
          await deliver(state.pending);
        } finally {
          state.sending = false;
        }
      }
    });

    ['vc-product', 'vc-order'].forEach((id) => attachLightDismiss($(id)));

    // Аккордеон вопросов для браузеров без <details name>
    if (typeof HTMLDetailsElement !== 'undefined' && !('name' in HTMLDetailsElement.prototype)) {
      doc.addEventListener(
        'toggle',
        (e) => {
          const d = e.target;
          if (!(d instanceof HTMLDetailsElement) || !d.open || !d.getAttribute('name')) return;
          doc.querySelectorAll(`details[name="${d.getAttribute('name')}"]`).forEach((other) => {
            if (other !== d) other.open = false;
          });
        },
        true
      );
    }

    // Нижняя панель на телефоне — после первого экрана
    const bar = $('vc-mobile-bar');
    const heroCta = doc.querySelector('.cta-row');
    if (bar && heroCta && typeof IntersectionObserver !== 'undefined') {
      new IntersectionObserver(([entry]) => {
        bar.classList.toggle('is-visible', !entry.isIntersecting && entry.boundingClientRect.top < 0);
      }).observe(heroCta);
    } else if (bar) {
      bar.classList.add('is-visible');
    }

    // Ссылки из Instagram: ?order=sense (&pkg=plus) открывает заказ, ?model=prox — характеристики
    const params = new URLSearchParams(window.location.search || '');
    const ids = new Set(getModels().map((m) => m.id));
    if (ids.has(params.get('order'))) {
      openOrder({ modelId: params.get('order'), packageId: params.get('pkg') === 'plus' ? 'plus' : 'base', source: 'link' });
    } else if (ids.has(params.get('model'))) {
      openProduct(params.get('model'));
    }

    const api = { state, openOrder, openProduct };
    window.__aeraVariantC = api;
    return api;
  }

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => initVariant(document));
    else initVariant(document);
  }

  return {
    MODEL_COPY,
    escapeHtml,
    formatNumber,
    formatPrice,
    bishkekClock,
    parsePhone,
    extractSubscriberDigits,
    formatPhone,
    nextPhoneValue,
    isValidPhone,
    detectOperator,
    phoneStatus,
    getModel,
    getPackage,
    priceRange,
    computeOrder,
    generateOrderId,
    buildLeadMessage,
    buildWhatsAppText,
    buildWhatsAppUrl,
    sendLead,
    readAttribution,
    initVariant
  };
});
