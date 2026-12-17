/**
 * Основная клиентская логика AERA Bishkek (вариант B в продакшене, app.js)
 */

(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    const config = require('./siteConfig.js');
    module.exports = factory(config);
  } else {
    root.AeraApp = root.AeraVariantB = factory(root.siteConfig || root.SITE_CONFIG);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (config) {
  'use strict';

  const siteConfig = config || (typeof window !== 'undefined' ? window.siteConfig : {});

  // --- Экранирование HTML для Telegram parse_mode: 'HTML' и безопасной вставки в DOM ---
  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // --- Форматирование чисел и цен ---
  function formatPrice(num) {
    const n = Number(num) || 0;
    return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' ' + (siteConfig.currencySymbol || 'сом');
  }

  function formatNumberOnly(num) {
    const n = Number(num) || 0;
    return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  }

  // --- Расчет времени полной очистки помещения (в минутах) ---
  // Стандартная формула воздухообмена: (площадь * высота_потолка_2.7м) / CADR * 60,
  // с калибровкой под экспресс-цикл циркуляции AERA (от 5 минут)
  function calculateCleaningMinutes(areaSqm, cadr) {
    const sqm = Math.max(8, Number(areaSqm) || 20);
    const cadrVal = Math.max(100, Number(cadr) || 240);
    const rawMinutes = (sqm * 2.7 * 60) / cadrVal / 3;
    return Math.max(4, Math.round(rawMinutes));
  }

  // --- Извлечение 9 цифр абонентского номера Кыргызстана (после +996 или 0) ---
  function extractKyrgyzSubscriberDigits(rawInput) {
    if (!rawInput) return '';
    let digits = String(rawInput).replace(/\D/g, '');
    if (digits.startsWith('996')) {
      digits = digits.slice(3);
    }
    if (digits.startsWith('0')) {
      digits = digits.slice(1);
    }
    return digits.slice(0, 9);
  }

  // --- Определение мобильного оператора Кыргызстана по коду (Mega, O!, Beeline, Бишкек) ---
  function detectKyrgyzOperator(phoneStr) {
    const digits = extractKyrgyzSubscriberDigits(phoneStr);
    const code = digits.slice(0, 3);
    const operators = siteConfig.kyrgyzOperators || [];
    const matched =
      code.length === 3
        ? operators.find((op) => (op.codes || op.prefixes || []).includes(code))
        : null;
    return {
      code,
      operatorId: matched ? matched.id || matched.name.toLowerCase() : null,
      operatorName: matched ? matched.name : null,
      isKnownOperator: Boolean(matched),
      isValidLength: digits.length === 9
    };
  }

  // --- Маска телефона Кыргызстана +996 (___) __-__-__ ---
  function formatKyrgyzPhone(rawInput) {
    if (!rawInput) return '';
    const digits = extractKyrgyzSubscriberDigits(rawInput);
    if (digits.length === 0) return '';

    let result = '+996 (' + digits.slice(0, 3);
    if (digits.length > 3) {
      result += ') ' + digits.slice(3, 5);
    }
    if (digits.length > 5) {
      result += '-' + digits.slice(5, 7);
    }
    if (digits.length > 7) {
      result += '-' + digits.slice(7, 9);
    }
    return result;
  }

  function isValidKyrgyzPhone(phoneStr) {
    if (!phoneStr) return false;
    const subscriberDigits = extractKyrgyzSubscriberDigits(phoneStr);
    return subscriberDigits.length === 9;
  }

  // --- Расчет суточного объема очищенного воздуха в литрах (CADR м³/ч -> л/сутки) ---
  function calculateDailyLiters(cadr) {
    const cadrVal = Math.max(0, Number(cadr) || 0);
    return Math.round(cadrVal * 1000 * 24);
  }

  // --- Расчет стоимости электроэнергии по тарифу Бишкека (1.64 сом/кВт·ч) ---
  function calculateElectricityCost(
    hoursPerDay = 24,
    powerW = siteConfig.economyCalculator?.powerWatts || 35,
    tariff = siteConfig.economyCalculator?.tariffSomPerKwh || 1.64
  ) {
    const hours = Math.max(1, Math.min(24, Number(hoursPerDay) || 24));
    const watts = Math.max(1, Number(powerW) || 35);
    const rate = Math.max(0.1, Number(tariff) || 1.64);
    const dailyKwh = (watts * hours) / 1000;
    const dailyCostSom = Number((dailyKwh * rate).toFixed(2));
    const monthlyCostSom = Math.round(dailyKwh * 30 * rate);
    return {
      hoursPerDay: hours,
      powerW: watts,
      tariff: rate,
      dailyKwh: Number(dailyKwh.toFixed(3)),
      dailyCostSom,
      monthlyCostSom
    };
  }

  // --- Поиск модели по ID ---
  function getModelById(modelId) {
    const models = siteConfig.models || [];
    return models.find((m) => m.id === modelId) || models[1] || models[0];
  }

  // --- Логика Умного конфигуратора ---
  // Поддерживает выбор по площади ('compact' | 'sense' | 'prox'), ползунку м² (10..60) и приоритету ('bedroom' | 'smog_auto' | 'max_360')
  function getRecommendedModel({ areaId, priorityId, sqm, lastChanged }) {
    const models = siteConfig.models || [];
    if (!models.length) return null;

    if (lastChanged === 'priority' && priorityId) {
      const byPriority = models.find((m) => m.priorityId === priorityId);
      if (byPriority) return byPriority;
    }

    if (lastChanged === 'slider' && typeof sqm === 'number') {
      if (sqm <= 25) return getModelById('compact');
      if (sqm <= 30) return getModelById('sense');
      return getModelById('prox');
    }

    if (lastChanged === 'area' && areaId) {
      const byArea = getModelById(areaId);
      if (byArea) return byArea;
    }

    // Комбинированное правило по умолчанию: выбираем модель, покрывающую максимум из требований площади и приоритета
    const rank = { compact: 1, sense: 2, prox: 3 };
    const priorityToModel = {
      bedroom: 'compact',
      smog_auto: 'sense',
      max_360: 'prox'
    };

    const areaModelId = areaId && rank[areaId] ? areaId : 'sense';
    const prioModelId = priorityToModel[priorityId] || areaModelId;
    const bestId = rank[prioModelId] > rank[areaModelId] ? prioModelId : areaModelId;
    return getModelById(bestId);
  }

  // --- Извлечение и сохранение UTM-меток и fbclid в sessionStorage ---
  const UTM_STORAGE_KEY = 'aera_utm_params_v1';
  const TRACKING_QUERY_KEYS = [
    'utm_source',
    'utm_medium',
    'utm_campaign',
    'utm_content',
    'utm_term',
    'fbclid'
  ];

  function readStoredUtmParams() {
    if (typeof window === 'undefined' || !window.sessionStorage) return {};
    try {
      const raw = window.sessionStorage.getItem(UTM_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return {};
      const cleaned = {};
      TRACKING_QUERY_KEYS.forEach((key) => {
        if (typeof parsed[key] === 'string' && parsed[key].trim()) {
          cleaned[key] = parsed[key].trim();
        }
      });
      return cleaned;
    } catch (_err) {
      return {};
    }
  }

  function saveStoredUtmParams(utm) {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    if (!utm || typeof utm !== 'object' || Object.keys(utm).length === 0) return;
    try {
      window.sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(utm));
    } catch (_err) {
      // Игнорируем ограничения sessionStorage в приватном режиме
    }
  }

  function extractUtmParams(searchStr) {
    const hasExplicitSearch = typeof searchStr === 'string';
    const query = hasExplicitSearch
      ? searchStr
      : typeof window !== 'undefined' && window.location
      ? window.location.search
      : '';
    const params = new URLSearchParams(query || '');
    const utm = {};
    TRACKING_QUERY_KEYS.forEach((key) => {
      const val = params.get(key);
      if (val) utm[key] = val;
    });
    if (hasExplicitSearch) {
      return utm;
    }
    if (Object.keys(utm).length > 0) {
      const merged = { ...readStoredUtmParams(), ...utm };
      saveStoredUtmParams(merged);
      return merged;
    }
    return readStoredUtmParams();
  }

  // --- Генерация текста и ссылки WhatsApp (Шаг 4, п. 3) ---
  function buildWhatsAppOrderText({ modelAndPackage, totalAmount, paymentMethod, phone }) {
    const cleanModelPkg = (modelAndPackage || 'AERA Sense (Комплект «Базовый»)').trim();
    const cleanAmount = Number(totalAmount) || 0;
    const cleanPayment = (paymentMethod || 'Предоплата').trim();
    const cleanPhone = (phone || '').trim();

    return `Здравствуйте, AERA! Хочу заказать: ${cleanModelPkg} на сумму ${cleanAmount} сом. Способ оплаты: ${cleanPayment}. Мой номер: ${cleanPhone}.`;
  }

  function buildWhatsAppUrl(orderData) {
    const waNumber = String(
      siteConfig.contacts?.whatsappNumber || siteConfig.WHATSAPP_NUMBER || '996706152244'
    ).replace(/\D/g, '');
    const text = buildWhatsAppOrderText(orderData);
    return `https://wa.me/${waNumber}?text=${encodeURIComponent(text)}`;
  }

  // --- Генерация ссылки быстрого чата консультации в WhatsApp ---
  function buildQuickWhatsAppChatUrl(customText) {
    if (!customText && siteConfig.contacts?.whatsappHref) {
      return siteConfig.contacts.whatsappHref;
    }
    const waNumber = String(
      siteConfig.contacts?.whatsappNumber || siteConfig.WHATSAPP_NUMBER || '996706152244'
    ).replace(/\D/g, '');
    const message = (
      customText ||
      siteConfig.quickWhatsAppMessage ||
      'Здравствуйте! Помогите, пожалуйста, подобрать очиститель AERA для квартиры'
    ).trim();
    return `https://wa.me/${waNumber}?text=${encodeURIComponent(message)}`;
  }

  // --- Генерация полезной нагрузки для Telegram Bot API (Шаг 4, п. 2) ---
  function buildTelegramPayload(orderData) {
    const {
      source = 'Сайт AERA Bishkek',
      name = 'Клиент',
      phone = '',
      district = '',
      modelName = 'AERA Sense',
      packageName = 'Базовый',
      modelAndPackage = '',
      paymentMethod = 'MBank',
      totalAmount = 0,
      utm = {}
    } = orderData;

    const utmEntries = Object.entries(utm || {});
    const utmString =
      utmEntries.length > 0
        ? utmEntries.map(([k, v]) => `${escapeHtml(k)}=${escapeHtml(v)}`).join(', ')
        : 'Прямой заход (без UTM)';

    const composedModelPkg = modelAndPackage || `${modelName} (${packageName})`;

    const lines = [
      '🏔 <b>Новый заказ AERA Bishkek!</b>',
      `📍 <b>Источник формы:</b> ${escapeHtml(source)}`,
      `👤 <b>Имя:</b> ${escapeHtml(name || 'Не указано')}`,
      `📞 <b>Телефон:</b> ${escapeHtml(phone)}`
    ];
    if (district) {
      lines.push(`🏘 <b>Район доставки:</b> ${escapeHtml(district)}`);
    }
    lines.push(
      `💨 <b>Модель:</b> ${escapeHtml(modelName)}`,
      `📦 <b>Комплект:</b> ${escapeHtml(packageName)}`,
      `🧾 <b>Состав заказа:</b> ${escapeHtml(composedModelPkg)}`,
      `💳 <b>Способ оплаты:</b> ${escapeHtml(paymentMethod)}`,
      `💰 <b>Сумма к оплате:</b> ${escapeHtml(formatPrice(totalAmount))} (${Number(totalAmount) || 0} KGS)`,
      `📊 <b>UTM-метки:</b> ${utmString}`
    );

    return {
      chat_id: siteConfig.TELEGRAM_CHAT_ID,
      text: lines.join('\n'),
      parse_mode: 'HTML',
      meta: {
        name: name || 'Не указано',
        phone,
        district: district || 'Бишкек',
        modelName,
        packageName,
        modelAndPackage: composedModelPkg,
        paymentMethod,
        totalAmount: Number(totalAmount) || 0,
        currency: 'KGS',
        utm
      }
    };
  }

  // --- События Meta Pixel + Google Tag Manager / GA4 ---
  const META_FBC_STORAGE_KEY = 'aera_meta_fbc_v1';

  function convertKgsToMetaUsd(kgsAmount) {
    const kgs = Math.max(0, Number(kgsAmount) || 0);
    const rate = Number(siteConfig.USD_RATE_KGS) || 87.45;
    if (!Number.isFinite(rate) || rate <= 0) return Number(kgs.toFixed(2));
    return Number((kgs / rate).toFixed(2));
  }

  function generateMetaEventId(prefix = 'evt') {
    const cleanPrefix = String(prefix || 'evt').replace(/[^a-z0-9_-]/gi, '').slice(0, 16) || 'evt';
    const rand = Math.random().toString(36).slice(2, 10);
    return `aera_${cleanPrefix}_${Date.now()}_${rand}`;
  }

  function getCookieValue(name) {
    if (typeof document === 'undefined' || !document.cookie) return '';
    const prefix = `${name}=`;
    const parts = document.cookie.split(';');
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i].trim();
      if (part.startsWith(prefix)) {
        try {
          return decodeURIComponent(part.slice(prefix.length)).trim();
        } catch (_err) {
          return part.slice(prefix.length).trim();
        }
      }
    }
    return '';
  }

  function getMetaClickContext(utm = {}) {
    const fbp = getCookieValue('_fbp');
    let fbc = getCookieValue('_fbc');
    if (!fbc && typeof window !== 'undefined' && window.sessionStorage) {
      try {
        fbc = window.sessionStorage.getItem(META_FBC_STORAGE_KEY) || '';
      } catch (_err) {
        fbc = '';
      }
    }
    if (!fbc && utm && typeof utm.fbclid === 'string' && utm.fbclid.trim()) {
      fbc = `fb.1.${Date.now()}.${utm.fbclid.trim()}`;
      if (typeof window !== 'undefined' && window.sessionStorage) {
        try {
          window.sessionStorage.setItem(META_FBC_STORAGE_KEY, fbc);
        } catch (_err) {
          // Игнорируем ограничения sessionStorage
        }
      }
    }
    const eventSourceUrl =
      typeof window !== 'undefined' && window.location && typeof window.location.href === 'string'
        ? window.location.href
        : '';
    return { fbp, fbc, eventSourceUrl };
  }

  function safeGtagEvent(eventName, params = {}) {
    if (typeof window !== 'undefined' && typeof window.gtag === 'function') {
      try {
        window.gtag('event', eventName, params);
      } catch (_err) {
        // Игнорируем ошибки блокировщиков аналитики
      }
    }
  }

  function safeFbqTrack(eventName, params = {}, eventId = null) {
    if (typeof window !== 'undefined' && typeof window.fbq === 'function') {
      try {
        if (eventId) {
          window.fbq('track', eventName, params, { eventID: eventId });
        } else {
          window.fbq('track', eventName, params);
        }
      } catch (_err) {
        // Игнорируем ошибки блокировщиков рекламы
      }
    }
    return eventId;
  }

  const WA_PLACEMENT_LABELS = {
    header: 'Шапка сайта',
    hero: 'Первый экран',
    delivery: 'Блок «Доставка и гарантия»',
    final_cta: 'Нижний блок',
    mobile_bar: 'Нижняя мобильная панель',
    order_success: 'Экран после оформления заказа',
    main: 'Кнопка на сайте'
  };

  function buildWhatsAppClickTelegramPayload({
    placement = 'main',
    modelName = '',
    page = '',
    utm = {},
    metaEventId = '',
    metaFbp = '',
    metaFbc = '',
    eventSourceUrl = ''
  } = {}) {
    const placeLabel = WA_PLACEMENT_LABELS[placement] || placement || 'Кнопка на сайте';
    const utmEntries = Object.entries(utm || {});
    const utmString =
      utmEntries.length > 0
        ? utmEntries.map(([k, v]) => `${escapeHtml(k)}=${escapeHtml(v)}`).join(', ')
        : 'Прямой заход (без UTM)';

    const lines = [
      '💬 <b>Клик по кнопке WhatsApp (AERA Bishkek)</b>',
      `📍 <b>Кнопка:</b> ${escapeHtml(placeLabel)}`
    ];
    if (page) {
      lines.push(`📄 <b>Страница:</b> ${escapeHtml(page)}`);
    }
    if (modelName) {
      lines.push(`💨 <b>Модель в подборе:</b> ${escapeHtml(modelName)}`);
    }
    lines.push(`📊 <b>UTM-метки:</b> ${utmString}`);

    const payload = {
      event_type: 'whatsapp_click',
      placement,
      text: lines.join('\n'),
      parse_mode: 'HTML',
      utm
    };
    if (metaEventId) payload.meta_event_id = metaEventId;
    if (metaFbp) payload.meta_fbp = metaFbp;
    if (metaFbc) payload.meta_fbc = metaFbc;
    if (eventSourceUrl) payload.event_source_url = eventSourceUrl;
    return payload;
  }

  let lastWaTelegramNotifyAt = 0;

  function trackWhatsAppClick(placement = 'main', options = {}) {
    const utm = options.utm || extractUtmParams();
    const metaCtx = getMetaClickContext(utm);
    let contactEventId = '';
    safeGtagEvent('whatsapp_click', {
      button_location: placement
    });
    if (placement !== 'order_success') {
      contactEventId = generateMetaEventId('contact');
      safeFbqTrack(
        'Contact',
        {
          content_name: 'whatsapp',
          content_category: placement
        },
        contactEventId
      );
    }

    if (options.sendTelegram === false) return;
    const now = Date.now();
    if (!options.force && now - lastWaTelegramNotifyAt < 3000) return;
    lastWaTelegramNotifyAt = now;

    const endpoint = siteConfig.ORDER_ENDPOINT;
    const fetchFn =
      options.fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
    if (!endpoint || !fetchFn) return;

    const page =
      options.page ||
      (typeof window !== 'undefined' && window.location ? window.location.pathname || '/' : '');
    const payload = buildWhatsAppClickTelegramPayload({
      placement,
      modelName: options.modelName || '',
      page,
      utm,
      metaEventId: contactEventId,
      metaFbp: metaCtx.fbp,
      metaFbc: metaCtx.fbc,
      eventSourceUrl: metaCtx.eventSourceUrl
    });

    try {
      Promise.resolve(
        fetchFn(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          keepalive: true,
          body: JSON.stringify(payload)
        })
      ).catch(() => {});
    } catch (_err) {
      // Не мешаем переходу в WhatsApp при сетевой ошибке
    }
  }

  function trackPhoneClick(placement = 'main') {
    safeGtagEvent('phone_click', {
      button_location: placement
    });
    safeFbqTrack(
      'Contact',
      {
        content_name: 'phone',
        content_category: placement
      },
      generateMetaEventId('contact')
    );
  }

  function trackViewContent(model, packageId = 'base') {
    if (!model) return;
    const pkg = model.packages?.[packageId] || model.packages?.base;
    const price = Number(pkg?.price ?? model.price) || 0;
    const itemId = model.sku || model.id;
    const metaCurrency = siteConfig.META_PIXEL_CURRENCY || 'USD';
    const metaValue = metaCurrency === 'USD' ? convertKgsToMetaUsd(price) : price;
    safeFbqTrack(
      'ViewContent',
      {
        content_ids: [itemId],
        content_name: model.name,
        content_type: 'product',
        value: metaValue,
        currency: metaCurrency,
        kgs_value: price
      },
      generateMetaEventId('vc')
    );
    safeGtagEvent('view_item', {
      currency: 'KGS',
      value: price,
      items: [
        {
          item_id: itemId,
          item_name: model.name,
          item_variant: packageId === 'plus' ? 'plus' : 'base',
          price
        }
      ]
    });
  }

  function trackAddToCart({ id, name, variant = '', price = 0, quantity = 1 } = {}) {
    const cleanPrice = Number(price) || 0;
    const cleanQty = Math.max(1, Number(quantity) || 1);
    const totalValue = cleanPrice * cleanQty;
    const metaCurrency = siteConfig.META_PIXEL_CURRENCY || 'USD';
    const metaValue = metaCurrency === 'USD' ? convertKgsToMetaUsd(totalValue) : totalValue;
    safeFbqTrack(
      'AddToCart',
      {
        content_ids: [String(id || 'item')],
        content_name: String(name || 'AERA'),
        content_type: 'product',
        value: metaValue,
        currency: metaCurrency,
        kgs_value: totalValue,
        num_items: cleanQty
      },
      generateMetaEventId('atc')
    );
    safeGtagEvent('add_to_cart', {
      currency: 'KGS',
      value: totalValue,
      items: [
        {
          item_id: String(id || 'item'),
          item_name: String(name || 'AERA'),
          item_variant: String(variant || ''),
          price: cleanPrice,
          quantity: cleanQty
        }
      ]
    });
  }

  function trackInitiateCheckout(cartState) {
    if (!cartState || !Array.isArray(cartState.items) || cartState.items.length === 0) return;
    const totalKgs = Number(cartState.totalAmount) || 0;
    const numItems = Number(cartState.totalCount) || cartState.items.reduce((sum, i) => sum + (Number(i.qty) || 1), 0);
    const contentIds = cartState.items.map((item) => {
      if (item.type === 'addon-filter') return siteConfig.filterCartridge?.id || 'FILTER-AR6662';
      const model = getModelById(item.modelId);
      return (model && (model.sku || model.id)) || String(item.modelId || 'item');
    });
    const metaCurrency = siteConfig.META_PIXEL_CURRENCY || 'USD';
    const metaValue = metaCurrency === 'USD' ? convertKgsToMetaUsd(totalKgs) : totalKgs;
    safeFbqTrack(
      'InitiateCheckout',
      {
        content_ids: contentIds,
        content_type: 'product',
        num_items: numItems,
        value: metaValue,
        currency: metaCurrency,
        kgs_value: totalKgs
      },
      generateMetaEventId('ic')
    );
    safeGtagEvent('begin_checkout', {
      currency: 'KGS',
      value: totalKgs,
      items: cartState.items.map((item) => ({
        item_id: String(item.modelId || item.key || 'item'),
        item_name: String(item.name || 'AERA'),
        price: Number(item.unitPrice) || 0,
        quantity: Number(item.qty) || 1
      }))
    });
  }

  function trackQuizComplete(recommendedModel = '') {
    safeGtagEvent('quiz_complete', {
      model: recommendedModel
    });
  }

  function trackGenerateLead({ totalAmount = 0, modelName = '', packageName = '', source = '' } = {}) {
    safeGtagEvent('generate_lead', {
      currency: 'KGS',
      value: Number(totalAmount) || 0,
      model: modelName,
      package: packageName,
      form_source: source
    });
  }

  // --- Отправка заказа: Meta Pixel + Telegram Webhook + WhatsApp Redirect (Шаг 4) ---
  async function submitOrder(orderInput, options = {}) {
    const utm = orderInput.utm || extractUtmParams();
    const metaCtx = getMetaClickContext(utm);
    const totalAmount = Number(orderInput.totalAmount) || 0;
    const modelName = orderInput.modelName || 'AERA Sense';
    const packageName = orderInput.packageName || 'Базовый';
    const modelAndPackage =
      orderInput.modelAndPackage || `${modelName} (Комплект «${packageName}»)`;
    const paymentMethod = orderInput.paymentMethod || 'MBank';
    const phone = String(orderInput.phone || '').trim();
    const name = String(orderInput.name || 'Клиент').trim();
    const rawDistrict = orderInput.district;
    const district =
      typeof rawDistrict === 'string'
        ? rawDistrict.trim()
        : rawDistrict && typeof rawDistrict.label === 'string'
        ? rawDistrict.label.trim()
        : '';
    const source = orderInput.source || 'Быстрый заказ';

    const normalizedOrder = {
      source,
      name,
      phone,
      district,
      modelName,
      packageName,
      modelAndPackage,
      paymentMethod,
      totalAmount,
      utm
    };

    // 1. Meta Pixel Lead Event (USD для корректной аналитики в USD-кабинете + eventID для дедупликации с CAPI) + GA4
    const metaCurrency = siteConfig.META_PIXEL_CURRENCY || 'USD';
    const metaValue = metaCurrency === 'USD' ? convertKgsToMetaUsd(totalAmount) : totalAmount;
    const leadEventId = generateMetaEventId('lead');
    const fbqPayload = {
      value: metaValue,
      currency: metaCurrency,
      kgs_value: totalAmount,
      content_name: modelName
    };
    if (typeof window !== 'undefined') {
      window.__aeraLastFbqEvent = ['track', 'Lead', fbqPayload, { eventID: leadEventId }];
      safeFbqTrack('Lead', fbqPayload, leadEventId);
    }
    trackGenerateLead({ totalAmount, modelName, packageName, source });
    trackQuizComplete(modelName);

    // 2. Подготовка POST-запроса в Telegram Bot API и ссылки WhatsApp
    const telegramPayload = buildTelegramPayload(normalizedOrder);
    const botToken = siteConfig.TELEGRAM_BOT_TOKEN;
    const telegramEndpoint =
      siteConfig.ORDER_ENDPOINT || `https://api.telegram.org/bot${botToken}/sendMessage`;
    const whatsappUrl = buildWhatsAppUrl(normalizedOrder);
    const whatsappText = buildWhatsAppOrderText(normalizedOrder);

    let telegramResponseOk = false;
    const fetchFn =
      options.fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);

    if (typeof window !== 'undefined') {
      window.__aeraLastTelegramRequest = {
        url: telegramEndpoint,
        payload: telegramPayload
      };
      window.__aeraLastWhatsAppUrl = whatsappUrl;
      window.__aeraLastOrder = {
        ...normalizedOrder,
        whatsappUrl,
        whatsappText,
        telegramEndpoint,
        telegramPayload
      };
    }

    // Запускаем отправку в Telegram и синхронно открываем WhatsApp в рамках пользовательского жеста (защита от блокировщиков всплывающих окон)
    const telegramPromise =
      fetchFn && (siteConfig.ORDER_ENDPOINT || botToken)
        ? Promise.resolve()
            .then(() =>
              fetchFn(telegramEndpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                keepalive: true,
                body: JSON.stringify({
                  chat_id: telegramPayload.chat_id,
                  text: telegramPayload.text,
                  parse_mode: telegramPayload.parse_mode,
                  source,
                  customer_name: name,
                  phone,
                  district,
                  model: modelName,
                  package: packageName,
                  payment_method: paymentMethod,
                  total_amount: totalAmount,
                  currency: 'KGS',
                  utm,
                  meta_event_id: leadEventId,
                  meta_fbp: metaCtx.fbp || undefined,
                  meta_fbc: metaCtx.fbc || undefined,
                  event_source_url: metaCtx.eventSourceUrl || undefined
                })
              })
            )
            .then((res) => Boolean(res && res.ok))
            .catch(() => false)
        : Promise.resolve(false);

    // 3. Синхронное открытие WhatsApp до await сетевого запроса, чтобы сохранить user activation
    if (typeof window !== 'undefined' && options.openWhatsApp !== false && typeof window.open === 'function') {
      try {
        window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
      } catch (_err) {
        // Fallback ссылка доступна в UI подтверждения
      }
    }

    telegramResponseOk = await telegramPromise;

    return {
      ok: true,
      telegramResponseOk,
      fbqPayload,
      telegramEndpoint,
      telegramPayload,
      whatsappUrl,
      whatsappText,
      order: normalizedOrder
    };
  }

  // --- Хранилище корзины (CartStore) ---
  function createCartStore(initialItems) {
    let items = Array.isArray(initialItems) ? [...initialItems] : [];
    let selectedPayment = (siteConfig.paymentMethods && siteConfig.paymentMethods[0]?.id) || 'MBank';
    const listeners = new Set();

    function notify() {
      const snapshot = getState();
      listeners.forEach((fn) => fn(snapshot));
    }

    function hasPurifier() {
      return items.some((item) => item.type === 'purifier' && item.qty > 0);
    }

    function getFilterPrices() {
      const fc = siteConfig.filterCartridge || { standalonePrice: 1290, bundlePrice: 690 };
      const variants = fc.variants || {};
      const hasSense = items.some((i) => i.type === 'purifier' && i.modelId === 'sense' && i.qty > 0);
      const hasProx = items.some((i) => i.type === 'purifier' && i.modelId === 'prox' && i.qty > 0);
      if (hasProx && !hasSense && variants.prox) {
        return {
          standalonePrice: variants.prox.standalonePrice || 1490,
          bundlePrice: variants.prox.bundlePrice || 790
        };
      }
      return {
        standalonePrice: fc.standalonePrice || 1290,
        bundlePrice: fc.bundlePrice || 690
      };
    }

    function getFilterUnitPrice() {
      const fp = getFilterPrices();
      return hasPurifier() ? fp.bundlePrice : fp.standalonePrice;
    }

    function getState() {
      const purifierPresent = hasPurifier();
      const fp = getFilterPrices();
      const filterUnitPrice = purifierPresent ? fp.bundlePrice : fp.standalonePrice;

      const enrichedItems = items.map((item) => {
        if (item.type === 'addon-filter') {
          const unitPrice = filterUnitPrice;
          const oldUnitPrice = fp.standalonePrice;
          return {
            ...item,
            unitPrice,
            oldUnitPrice,
            lineTotal: unitPrice * item.qty,
            lineOldTotal: oldUnitPrice * item.qty,
            isBundleDiscounted: purifierPresent
          };
        }
        return {
          ...item,
          lineTotal: item.unitPrice * item.qty,
          lineOldTotal: (item.oldUnitPrice || item.unitPrice) * item.qty
        };
      });

      const totalCount = enrichedItems.reduce((sum, i) => sum + i.qty, 0);
      const totalAmount = enrichedItems.reduce((sum, i) => sum + i.lineTotal, 0);
      const totalOldAmount = enrichedItems.reduce((sum, i) => sum + i.lineOldTotal, 0);
      const totalSavings = Math.max(0, totalOldAmount - totalAmount);

      return {
        items: enrichedItems,
        totalCount,
        totalAmount,
        totalOldAmount,
        totalSavings,
        hasPurifier: purifierPresent,
        filterUnitPrice,
        filterStandalonePrice: fp.standalonePrice,
        selectedPayment
      };
    }

    function addPurifier(modelId, packageId = 'base', qty = 1) {
      const model = getModelById(modelId);
      if (!model) return getState();
      const pkg = model.packages?.[packageId] || model.packages?.base;
      const key = `${model.id}__${pkg.id}`;

      const existing = items.find((i) => i.key === key);
      if (existing) {
        existing.qty = Math.min(10, existing.qty + qty);
      } else {
        items.push({
          key,
          type: 'purifier',
          modelId: model.id,
          sku: model.sku,
          name: model.name,
          packageId: pkg.id,
          packageTitle: pkg.title,
          packageShortTitle: pkg.shortTitle,
          unitPrice: pkg.price,
          oldUnitPrice: pkg.oldPrice,
          image: model.image,
          badge: model.shortBadge || model.badge,
          qty: Math.max(1, qty)
        });
      }
      notify();
      return getState();
    }

    function addFilterAddon(qty = 1) {
      const fc = siteConfig.filterCartridge;
      const key = 'addon__filter-hepa-h13';
      const existing = items.find((i) => i.key === key);
      if (existing) {
        existing.qty = Math.min(10, existing.qty + qty);
      } else {
        items.push({
          key,
          type: 'addon-filter',
          modelId: fc.id,
          sku: 'HEPA-H13-CARBON',
          name: fc.shortName,
          packageId: 'addon',
          packageTitle: 'Спеццена к заказу',
          packageShortTitle: 'Доп. фильтр HEPA H13 + Carbon',
          unitPrice: getFilterUnitPrice(),
          oldUnitPrice: fc.standalonePrice,
          image: fc.image,
          badge: 'HEPA H13 + Carbon',
          qty: Math.max(1, qty)
        });
      }
      notify();
      return getState();
    }

    function updateQty(key, delta) {
      const idx = items.findIndex((i) => i.key === key);
      if (idx === -1) return getState();
      const nextQty = items[idx].qty + delta;
      if (nextQty <= 0) {
        items.splice(idx, 1);
      } else {
        items[idx].qty = Math.min(10, nextQty);
      }
      notify();
      return getState();
    }

    function removeItem(key) {
      items = items.filter((i) => i.key !== key);
      notify();
      return getState();
    }

    function clear() {
      items = [];
      notify();
      return getState();
    }

    function setPaymentMethod(paymentId) {
      selectedPayment = paymentId;
      notify();
      return getState();
    }

    function getOrderSummaryStrings() {
      const state = getState();
      if (state.items.length === 0) {
        return {
          modelName: 'Не выбрано',
          packageName: 'Не выбрано',
          modelAndPackage: 'Корзина пуста'
        };
      }

      const parts = state.items.map((item) => {
        if (item.type === 'addon-filter') {
          return `${item.name} × ${item.qty} шт.`;
        }
        return `${item.name} (${item.packageShortTitle}) × ${item.qty} шт.`;
      });

      const primaryPurifiers = state.items
        .filter((i) => i.type === 'purifier')
        .map((i) => i.name);
      const primaryPackages = state.items
        .filter((i) => i.type === 'purifier')
        .map((i) => i.packageShortTitle);

      const hasExtraCartAddon = state.items.some((i) => i.type === 'addon-filter');
      const packageLabel =
        primaryPackages.length > 0
          ? primaryPackages.join(', ') + (hasExtraCartAddon ? ' + Запасной картридж HEPA H13' : '')
          : 'Сменный картридж HEPA H13 + Active Carbon';

      return {
        modelName: primaryPurifiers.length > 0 ? primaryPurifiers.join(', ') : state.items[0].name,
        packageName: packageLabel,
        modelAndPackage: parts.join(' + ')
      };
    }

    function subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    }

    return {
      getState,
      addPurifier,
      addFilterAddon,
      updateQty,
      removeItem,
      clear,
      setPaymentMethod,
      getOrderSummaryStrings,
      subscribe
    };
  }

  // --- Полифилл Light Dismiss для <dialog closedby="any"> + сброс returnValue (modern-web-guidance: dialog) ---
  function attachDialogLightDismissFallback(dialog) {
    if (!dialog || typeof HTMLDialogElement === 'undefined') return;
    dialog.addEventListener('close', () => {
      dialog.returnValue = '';
    });
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e) => {
        const rect = dialog.getBoundingClientRect();
        return (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        );
      };
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (event) => {
        pressedOutside = outside(event);
      });
      dialog.addEventListener('pointerup', (event) => {
        if (pressedOutside && outside(event)) dialog.close();
      });
    }
  }

  function openDialogModal(dialog) {
    if (!dialog) return;
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch (_err) {
          dialog.setAttribute('open', '');
        }
      }
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function closeDialogModal(dialog) {
    if (!dialog) return;
    if (typeof dialog.close === 'function' && dialog.open) {
      dialog.close();
    } else {
      dialog.removeAttribute('open');
    }
  }

  // --- Безопасная работа с localStorage (корзина и профиль клиента) ---
  const STORAGE_KEYS = {
    CART: 'aera_vb_cart_v1',
    PROFILE: 'aera_vb_profile_v1'
  };

  function loadStorageJson(key) {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return null;
      const raw = window.localStorage.getItem(key);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (_err) {
      return null;
    }
  }

  function saveStorageJson(key, value) {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return false;
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (_err) {
      return false;
    }
  }

  // --- Тестовый вариант B: контент и инициирование интерфейса ---
  const VB_CONTENT = {
    compact: {
      forWhom: 'Для спальни и детской',
      sensor: 'Нет, ручные режимы'
    },
    sense: {
      forWhom: 'Для гостиной или однокомнатной квартиры',
      sensor: 'Есть, LCD-экран'
    },
    prox: {
      forWhom: 'Для зала, студии и частного дома',
      sensor: 'Есть, OLED-экран'
    }
  };

  const MODEL_PAGE_URLS = {
    compact: '/compact',
    sense: '/sense',
    prox: '/pro-x'
  };

  const MODEL_ALT_TEXTS = {
    compact: 'Воздухоочиститель AERA Compact (AR-6614) с фильтром HEPA H13 для спальни и детской до 25 м²',
    sense: 'Воздухоочиститель AERA Sense (AR-6662) с датчиком PM2.5 и HEPA H13 для квартиры до 30 м²',
    prox: 'Воздухоочиститель AERA Pro X (AR-669) с фильтром HEPA H13 для большого зала и дома до 50 м²'
  };

  const WEBP_SOURCES = new Set([
    '/assets/hero-room.png',
    '/assets/aera-compact-main.png',
    '/assets/aera-sense-main.png',
    '/assets/aera-prox-main.png',
    '/assets/aera-sense-smooth.png',
    '/assets/aera-prox-top.png'
  ]);

  function pictureHtml(src, alt, extraImgAttrs = 'loading="lazy" decoding="async"') {
    const cleanSrc = src || '/assets/purifier-sense.svg';
    const safeSrc = escapeHtml(cleanSrc);
    const safeAlt = escapeHtml(alt || '');
    if (WEBP_SOURCES.has(cleanSrc)) {
      const webpSrc = escapeHtml(cleanSrc.replace(/\.png$/i, '.webp'));
      return `<picture><source type="image/webp" srcset="${webpSrc}" /><img src="${safeSrc}" alt="${safeAlt}" ${extraImgAttrs} /></picture>`;
    }
    return `<img src="${safeSrc}" alt="${safeAlt}" ${extraImgAttrs} />`;
  }

  function initVariant(doc = typeof document !== 'undefined' ? document : null) {
    if (!doc) return null;

    if (typeof window !== 'undefined') {
      window.__fbqEvents = window.__fbqEvents || [];
      if (typeof window.fbq !== 'function') {
        window.fbq = function (...args) {
          window.__fbqEvents.push(args);
        };
      }
    }

    // Пустая корзина по умолчанию (восстанавливается только из ключа варианта B)
    const savedCartState = loadStorageJson(STORAGE_KEYS.CART);
    const initialCartItems =
      savedCartState && Array.isArray(savedCartState.items)
        ? savedCartState.items
            .filter((item) => item && item.qty > 0)
            .map((item) => {
              if (item.type === 'purifier' && item.modelId) {
                const latestModel = getModelById(item.modelId);
                if (latestModel) {
                  const pkg =
                    latestModel.packages?.[item.packageId] || latestModel.packages?.base || {};
                  return {
                    ...item,
                    sku: latestModel.sku,
                    name: latestModel.name,
                    packageTitle: item.packageId === 'plus' ? 'Комплект «Плюс»' : 'Комплект «Базовый»',
                    packageShortTitle: item.packageId === 'plus' ? 'Плюс' : 'Базовый',
                    unitPrice: pkg.price || latestModel.price || item.unitPrice,
                    oldUnitPrice: pkg.oldPrice || latestModel.oldPrice || item.oldUnitPrice
                  };
                }
              }
              return item;
            })
        : [];

    const cartStore = createCartStore(initialCartItems);

    function persistCartState(state) {
      const current = state || cartStore.getState();
      saveStorageJson(STORAGE_KEYS.CART, {
        items: current.items.map((item) => ({
          key: item.key,
          type: item.type,
          modelId: item.modelId,
          sku: item.sku,
          name: item.name,
          packageId: item.packageId,
          packageTitle: item.packageTitle,
          packageShortTitle: item.packageShortTitle,
          unitPrice: item.unitPrice,
          oldUnitPrice: item.oldUnitPrice,
          image: item.image,
          qty: item.qty
        }))
      });
    }

    const savedProfile = loadStorageJson(STORAGE_KEYS.PROFILE) || {};
    const customerProfile = {
      name: typeof savedProfile.name === 'string' ? savedProfile.name : '',
      phone: typeof savedProfile.phone === 'string' ? savedProfile.phone : ''
    };

    function syncProfileInputsToDom() {
      ['vb-p-name', 'vb-cart-name'].forEach((id) => {
        const el = doc.getElementById(id);
        if (el && customerProfile.name && !el.value) {
          el.value = customerProfile.name;
        }
      });
      ['vb-p-phone', 'vb-cart-phone'].forEach((id) => {
        const el = doc.getElementById(id);
        if (el && customerProfile.phone && !el.value) {
          el.value = customerProfile.phone;
          updatePhoneHint(el);
        }
      });
    }

    function saveCustomerProfile(partial = {}) {
      if (typeof partial.name === 'string') customerProfile.name = partial.name;
      if (typeof partial.phone === 'string') customerProfile.phone = partial.phone;
      saveStorageJson(STORAGE_KEYS.PROFILE, customerProfile);
      syncProfileInputsToDom();
    }

    const quizState = {
      step: 1,
      areaId: 'sense',
      priorityId: 'smog_auto',
      packageId: 'plus',
      modelId: 'sense'
    };

    const modalState = {
      modelId: 'sense',
      packageId: 'base',
      galleryIndex: 0
    };

    function showToast(message) {
      const toast = doc.getElementById('vb-toast');
      if (!toast) return;
      toast.textContent = message;
      toast.hidden = false;
      clearTimeout(toast._hideTimer);
      toast._hideTimer = setTimeout(() => {
        toast.hidden = true;
      }, 2400);
    }

    function updatePhoneHint(input) {
      if (!input) return;
      const hintEl = input.closest('.field-wrap, .field, form')?.querySelector('[data-phone-hint]');
      if (!hintEl) return;
      const info = detectKyrgyzOperator(input.value);
      if (!info.code) {
        hintEl.textContent = '';
        return;
      }
      if (info.isKnownOperator) {
        hintEl.textContent = `${info.operatorName} (${info.code})${info.isValidLength ? ' ✓' : ''}`;
      } else if (info.code.length === 3) {
        hintEl.textContent = `Код ${info.code}`;
      } else {
        hintEl.textContent = '';
      }
    }

    function bindContactLinks() {
      const contacts = siteConfig.contacts || {};
      const phoneHref = contacts.phoneHref || 'tel:+996706152244';
      const phoneDisplay = contacts.phoneDisplay || '+996 (706) 15-22-44';
      const whatsappHref = contacts.whatsappHref || buildQuickWhatsAppChatUrl();
      const instagramHref = typeof contacts.instagramHref === 'string' ? contacts.instagramHref.trim() : '';
      const instagramHandle = typeof contacts.instagramHandle === 'string' ? contacts.instagramHandle.trim() : '';

      doc.querySelectorAll('[data-contact-phone]').forEach((el) => {
        el.setAttribute('href', phoneHref);
        if (el.textContent && el.textContent.includes('996') && el.children.length === 0) {
          el.textContent = phoneDisplay;
        }
      });

      doc.querySelectorAll('[data-contact-whatsapp]').forEach((el) => {
        el.setAttribute('href', whatsappHref);
      });

      doc.querySelectorAll('[data-contact-instagram]').forEach((el) => {
        if (instagramHref) {
          el.setAttribute('href', instagramHref);
          el.hidden = false;
          const label = el.querySelector('[data-instagram-label]');
          if (label && instagramHandle) {
            label.textContent = instagramHandle.startsWith('@') ? instagramHandle : `@${instagramHandle}`;
          }
        } else {
          el.hidden = true;
        }
      });
    }

    function renderPriceRange() {
      const el = doc.getElementById('vb-price-range');
      const models = siteConfig.models || [];
      if (!el || !models.length) return;
      const prices = models.map((m) => Number(m.price) || 0).filter(Boolean);
      const minPrice = Math.min(...prices);
      const maxPrice = Math.max(...prices);
      el.textContent = `Цены от ${formatNumberOnly(minPrice)} до ${formatPrice(maxPrice)}`;
    }

  const AQI_ENDPOINT = siteConfig.AQI_ENDPOINT || '/api/aqi';
  const SENSOR_COMMUNITY_BISHKEK_URL =
    'https://data.sensor.community/airrohr/v1/filter/area=42.8746,74.5698,15';
  const OPEN_METEO_BISHKEK_URL =
    'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=42.8746&longitude=74.5698&current=pm2_5,pm10,us_aqi&timezone=Asia%2FBishkek';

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
    const shifted = new Date(d.getTime() + 6 * 3600 * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    return (
      `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}` +
      `T${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}`
    );
  }

  function parseSensorCommunityRows(rows) {
    if (!Array.isArray(rows) || rows.length === 0) return null;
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
    if (!readings.length) return null;

    const pm25List = readings.map((r) => r.pm25).sort((a, b) => a - b);
    const pm10List = readings.map((r) => r.pm10).filter((v) => v !== null);
    const avgPm25 = pm25List.reduce((acc, v) => acc + v, 0) / pm25List.length;
    const maxPm25 = pm25List[pm25List.length - 1];
    const minPm25 = pm25List[0];
    const avgPm10 = pm10List.length ? pm10List.reduce((acc, v) => acc + v, 0) / pm10List.length : null;
    const newestTs = Math.max(...readings.map((r) => r.tsMs).filter(Boolean));

    return {
      source: 'Sensor.Community',
      sourceUrl: 'https://maps.sensor.community/#12/42.8746/74.5698',
      stationCount: readings.length,
      current: {
        us_aqi: pm25ToUsAqi(avgPm25),
        pm2_5: Number(avgPm25.toFixed(1)),
        pm10: avgPm10 !== null ? Number(avgPm10.toFixed(1)) : null,
        min_pm2_5: Number(minPm25.toFixed(1)),
        max_pm2_5: Number(maxPm25.toFixed(1)),
        max_us_aqi: pm25ToUsAqi(maxPm25),
        time: newestTs ? toBishkekIsoTime(new Date(newestTs)) : toBishkekIsoTime(new Date())
      }
    };
  }

  function pluralSensors(n) {
    const mod100 = n % 100;
    const mod10 = n % 10;
    if (mod100 >= 11 && mod100 <= 14) return `${n} датчиков`;
    if (mod10 === 1) return `${n} датчик`;
    if (mod10 >= 2 && mod10 <= 4) return `${n} датчика`;
    return `${n} датчиков`;
  }

  function pluralStations(n) {
    const mod100 = n % 100;
    const mod10 = n % 10;
    if (mod100 >= 11 && mod100 <= 14) return `${n} станций`;
    if (mod10 === 1) return `${n} станция`;
    if (mod10 >= 2 && mod10 <= 4) return `${n} станции`;
    return `${n} станций`;
  }

  function classifyUsAqi(aqi) {
    const val = Number(aqi);
    if (!Number.isFinite(val) || val < 0) return null;
    if (val <= 50) return { label: 'Хорошо', mod: 'aqi-level--good' };
    if (val <= 100) return { label: 'Умеренно', mod: 'aqi-level--mod' };
    if (val <= 150) return { label: 'Повышенный уровень', mod: 'aqi-level--bad' };
    if (val <= 200) return { label: 'Высокий уровень', mod: 'aqi-level--bad' };
    return { label: 'Очень высокий уровень', mod: 'aqi-level--bad' };
  }

  function renderCatalog() {
      const container = doc.getElementById('vb-models');
      if (!container || container.hasAttribute('data-static-catalog')) return;

      container.innerHTML = (siteConfig.models || [])
        .map((model, idx) => {
          const copy = VB_CONTENT[model.id] || {};
          const hitClass = model.isHit ? ' product--hit' : '';
          const modelUrl = MODEL_PAGE_URLS[model.id] || '/';
          const altText = MODEL_ALT_TEXTS[model.id] || model.name;
          const imgAttrs = idx === 0 ? 'loading="eager" fetchpriority="high" decoding="async"' : 'loading="lazy" decoding="async"';
          return `
            <article id="product-${escapeHtml(model.id)}" class="product${hitClass}" data-product="${escapeHtml(model.id)}">
              <div class="product-top">
                ${model.isHit ? '<p class="product-hit">Хит продаж</p>' : ''}
                <div class="product-media">
                  ${pictureHtml(model.image, altText, imgAttrs)}
                </div>
                <h3><a href="${modelUrl}" class="product-link">${escapeHtml(model.name)}</a></h3>
                <p class="product-area">${escapeHtml(model.specs?.area || '')}</p>
                <p class="product-for">${escapeHtml(copy.forWhom || '')}</p>
                <dl class="specs">
                  <div>
                    <dt>Производительность</dt>
                    <dd>${model.cadr} м³/ч</dd>
                  </div>
                  <div>
                    <dt>Шум в ночном режиме</dt>
                    <dd>${model.noiseDb} дБ</dd>
                  </div>
                  <div>
                    <dt>Датчик PM2.5</dt>
                    <dd>${escapeHtml(copy.sensor || '')}</dd>
                  </div>
                </dl>
              </div>
              <div class="product-bottom">
                <p class="product-price">${formatPrice(model.price)}</p>
                ${
                  model.plusPrice
                    ? `<p class="product-plus">С запасным фильтром — ${formatPrice(model.plusPrice)}</p>`
                    : '<p class="product-plus">Сменные фильтры в ближайшей поставке</p>'
                }
                <div class="product-actions">
                  <button type="button" class="btn-dark" data-order="${escapeHtml(model.id)}">Заказать</button>
                  <a href="${modelUrl}" class="link">Характеристики</a>
                </div>
              </div>
            </article>
          `;
        })
        .join('');
    }

    function renderAqiPayload(payload, statusEl, levelEl, sourceLinkEl) {
      const cur = payload && payload.current ? payload.current : null;
      if (!cur || !Number.isFinite(Number(cur.us_aqi))) return null;

      const aqi = Math.round(Number(cur.us_aqi));
      const hasPm25 = cur.pm2_5 !== null && cur.pm2_5 !== undefined && Number.isFinite(Number(cur.pm2_5));
      const pm25Num = hasPm25 ? Number(cur.pm2_5) : null;
      const pm25 = pm25Num !== null ? pm25Num.toFixed(1) : null;
      const maxPm25 = Number.isFinite(Number(cur.max_pm2_5)) ? Number(cur.max_pm2_5) : null;
      const maxAqi = Number.isFinite(Number(cur.max_us_aqi)) ? Math.round(Number(cur.max_us_aqi)) : null;
      const maxStation = typeof cur.max_station === 'string' ? cur.max_station.trim() : '';
      const stations = Number(payload.stationCount) || 0;
      const timeMatch = typeof cur.time === 'string' ? cur.time.match(/T(\d{2}:\d{2})/) : null;

      let detail = '';
      if (pm25Num !== null) {
        if (stations >= 2 && maxPm25 !== null && maxPm25 >= pm25Num * 1.6) {
          detail = ` (${pluralSensors(stations)} в городе, пик ${maxPm25.toFixed(1)} мкг/м³${timeMatch ? `, ${timeMatch[1]}` : ''})`;
        } else if (stations >= 2) {
          detail = ` (${pluralSensors(stations)}${timeMatch ? `, обновлено в ${timeMatch[1]}` : ''})`;
        } else if (timeMatch) {
          detail = `, обновлено в ${timeMatch[1]}`;
        }
      } else {
        if (stations >= 2 && maxAqi !== null && (maxAqi >= aqi + 25 || (maxAqi >= 100 && maxAqi > aqi))) {
          detail = ` (${pluralStations(stations)}, пик AQI ${maxAqi}${maxStation ? ` — ${maxStation}` : ''}${timeMatch ? `, ${timeMatch[1]}` : ''})`;
        } else if (stations >= 2) {
          detail = ` (${pluralStations(stations)}${timeMatch ? `, обновлено в ${timeMatch[1]}` : ''})`;
        } else if (timeMatch) {
          detail = `, обновлено в ${timeMatch[1]}`;
        }
      }

      statusEl.textContent = pm25 !== null
        ? `Бишкек сейчас: AQI ${aqi}, PM2.5 — ${pm25} мкг/м³${detail}`
        : `Бишкек сейчас: AQI ${aqi}${detail}`;

      const cls = classifyUsAqi(aqi);
      if (levelEl && cls) {
        levelEl.textContent = cls.label;
        levelEl.className = `aqi-level ${cls.mod}`;
        levelEl.hidden = false;
      }

      if (sourceLinkEl && payload.source && payload.sourceUrl) {
        sourceLinkEl.textContent = payload.source;
        sourceLinkEl.setAttribute('href', payload.sourceUrl);
      }

      return cur;
    }

    async function fetchLiveAirQuality(fetchImpl) {
      const statusEl = doc.getElementById('vb-aqi-status');
      const levelEl = doc.getElementById('vb-aqi-level');
      const sourceLinkEl = doc.getElementById('vb-aqi-source-link');
      if (!statusEl) return null;

      const fn = fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
      if (!fn) {
        statusEl.textContent = 'Уровень загрязнения в Бишкеке меняется каждый час';
        if (levelEl) levelEl.hidden = true;
        return null;
      }

      const fetchJson = async (url, timeoutMs) => {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
        try {
          const res = await fn(url, controller ? { signal: controller.signal } : {});
          if (!res || !res.ok) throw new Error('AQI HTTP error');
          return await res.json();
        } finally {
          if (timer) clearTimeout(timer);
        }
      };

      try {
        if (fetchImpl) {
          const raw = await fetchJson(AQI_ENDPOINT, 6000);
          const payload = Array.isArray(raw) ? parseSensorCommunityRows(raw) : raw;
          const rendered = renderAqiPayload(payload, statusEl, levelEl, sourceLinkEl);
          if (!rendered) throw new Error('AQI payload invalid');
          return rendered;
        }

        const attempts = [
          async () => await fetchJson(AQI_ENDPOINT, 4500),
          async () => parseSensorCommunityRows(await fetchJson(SENSOR_COMMUNITY_BISHKEK_URL, 6000)),
          async () => {
            const raw = await fetchJson(OPEN_METEO_BISHKEK_URL, 5500);
            return raw && raw.current
              ? { source: 'Open-Meteo', sourceUrl: 'https://open-meteo.com/', stationCount: 0, current: raw.current }
              : null;
          }
        ];

        for (const attempt of attempts) {
          try {
            const payload = await attempt();
            const rendered = renderAqiPayload(payload, statusEl, levelEl, sourceLinkEl);
            if (rendered) return rendered;
          } catch (_attemptErr) {
            // Переходим к следующему источнику замеров
          }
        }

        throw new Error('AQI sources unavailable');
      } catch (_err) {
        statusEl.textContent =
          'Уровень загрязнения в Бишкеке меняется каждый час, актуальные замеры смотрите на Sensor.Community и IQAir';
        if (levelEl) levelEl.hidden = true;
        return null;
      }
    }

    let cachedDiscreteDisplaySupport = null;
    function canTransitionDisplay() {
      if (cachedDiscreteDisplaySupport !== null) return cachedDiscreteDisplaySupport;
      if (typeof window === 'undefined' || !doc.body) return false;
      if (!window.CSS || !window.CSS.supports || !window.CSS.supports('transition-behavior', 'allow-discrete')) {
        cachedDiscreteDisplaySupport = false;
        return false;
      }
      const probe = doc.createElement('div');
      probe.style.cssText =
        'position:fixed;visibility:hidden;pointer-events:none;display:block;transition:display 10ms;transition-behavior:allow-discrete';
      doc.body.appendChild(probe);
      void probe.offsetHeight;
      probe.style.display = 'none';
      cachedDiscreteDisplaySupport = window.getComputedStyle(probe).display === 'block';
      probe.remove();
      return cachedDiscreteDisplaySupport;
    }

    let quizRenderToken = 0;
    let quizAdvanceTimer = null;
    let prevQuizModelKey = '';

    function setStepVisibility(fs, shouldShow, token, immediate) {
      if (!fs) return;
      if (shouldShow) {
        fs.removeAttribute('data-closing');
        fs.hidden = false;
        return;
      }
      if (fs.hidden && !fs.hasAttribute('data-closing')) return;
      if (immediate || canTransitionDisplay()) {
        fs.removeAttribute('data-closing');
        fs.hidden = true;
        return;
      }
      fs.setAttribute('data-closing', '');
      const anims = typeof fs.getAnimations === 'function' ? fs.getAnimations() : [];
      const done =
        anims.length > 0
          ? Promise.race([
              Promise.allSettled(anims.map((a) => a.finished)),
              new Promise((resolve) => setTimeout(resolve, 220))
            ])
          : Promise.resolve();
      done.then(() => {
        if (token !== quizRenderToken || !fs.hasAttribute('data-closing')) return;
        fs.removeAttribute('data-closing');
        fs.hidden = true;
      });
    }

    function animateResultPanel() {
      const panel = doc.getElementById('vb-result');
      if (!panel) return;
      panel.classList.add('is-entering');
      void panel.offsetHeight;
      panel.classList.remove('is-entering');
    }

    function renderQuiz(opts = {}) {
      const model = getModelById(quizState.modelId);
      if (!model) return;

      const step = Math.max(1, Math.min(3, Number(quizState.step) || 1));
      const plusPkg = model.packages?.plus;
      if (!plusPkg && quizState.packageId === 'plus') {
        quizState.packageId = 'base';
      }
      const pkg = model.packages?.[quizState.packageId] || model.packages?.plus || model.packages?.base;
      const token = ++quizRenderToken;

      const stepLabel = doc.getElementById('vb-step-label');
      if (stepLabel) stepLabel.textContent = `Вопрос ${step} из 3`;

      const progressBar = doc.getElementById('vb-progress');
      if (progressBar) {
        progressBar.style.width = `${((step / 3) * 100).toFixed(2)}%`;
      }

      [1, 2, 3].forEach((n) => {
        const fs = doc.querySelector(`fieldset.step[data-step="${n}"]`);
        setStepVisibility(fs, n === step, token, Boolean(opts.immediate));
      });

      const prevBtn = doc.getElementById('vb-prev');
      const nextBtn = doc.getElementById('vb-next');
      if (prevBtn) prevBtn.hidden = step === 1;
      if (nextBtn) nextBtn.hidden = step === 3;

      doc.querySelectorAll('input[name="vb-area"]').forEach((input) => {
        input.checked = input.value === quizState.areaId;
      });
      doc.querySelectorAll('input[name="vb-priority"]').forEach((input) => {
        input.checked = input.value === quizState.priorityId;
      });
      doc.querySelectorAll('input[name="vb-package"]').forEach((input) => {
        input.checked = input.value === quizState.packageId;
      });
      const quizPlusOption = doc.getElementById('vb-quiz-plus-option');
      const quizPlusText = doc.getElementById('vb-quiz-plus-text');
      if (quizPlusOption) {
        quizPlusOption.hidden = !plusPkg;
      }
      if (quizPlusText && plusPkg) {
        const extra = plusPkg.extraFilterPrice || siteConfig.filterCartridge?.bundlePrice || 690;
        quizPlusText.textContent = `С запасным фильтром на следующий сезон, +${formatPrice(extra)}`;
      }

      const resultWebp = doc.getElementById('vb-result-webp');
      const resultImg = doc.getElementById('vb-result-img');
      if (resultWebp && WEBP_SOURCES.has(model.image)) {
        resultWebp.setAttribute('srcset', model.image.replace(/\.png$/i, '.webp'));
      }
      if (resultImg) {
        resultImg.src = model.image;
        resultImg.alt = MODEL_ALT_TEXTS[model.id] || model.name;
      }

      const titleEl = doc.getElementById('vb-result-title');
      const areaEl = doc.getElementById('vb-result-area');
      const priceEl = doc.getElementById('vb-result-price');
      if (titleEl) titleEl.textContent = `${model.name} (${model.sku})`;
      if (areaEl) areaEl.textContent = `${model.specs?.area || ''}, ${model.cadr} м³/ч`;
      if (priceEl && pkg) priceEl.textContent = formatPrice(pkg.price);

      const nextModelKey = `${model.id}__${pkg ? pkg.id : ''}`;
      if (opts.animateResult && prevQuizModelKey && prevQuizModelKey !== nextModelKey) {
        animateResultPanel();
      }
      prevQuizModelKey = nextModelKey;
    }

    function renderProductDialog() {
      const model = getModelById(modalState.modelId);
      if (!model) return;
      const basePkg = model.packages?.base;
      const plusPkg = model.packages?.plus;
      if (!plusPkg && modalState.packageId === 'plus') {
        modalState.packageId = 'base';
      }
      const pkg = model.packages?.[modalState.packageId] || basePkg;
      const gallery = model.gallery || [{ src: model.image, alt: model.name }];
      const activeSlide = gallery[modalState.galleryIndex] || gallery[0];

      const mediaEl = doc.getElementById('vb-p-media');
      if (mediaEl) {
        mediaEl.innerHTML = pictureHtml(activeSlide.src, activeSlide.alt || model.name, 'loading="eager" decoding="async"');
      }

      const thumbsEl = doc.getElementById('vb-p-thumbs');
      if (thumbsEl) {
        thumbsEl.innerHTML = gallery
          .map(
            (item, idx) => `
              <button
                type="button"
                class="thumb${idx === modalState.galleryIndex ? ' is-active' : ''}"
                aria-label="Фото ${idx + 1}"
                aria-pressed="${idx === modalState.galleryIndex ? 'true' : 'false'}"
                data-p-thumb="${idx}"
              >
                ${pictureHtml(item.src, item.alt || `${model.name} — фото ${idx + 1}`, 'loading="lazy" decoding="async"')}
              </button>
            `
          )
          .join('');
      }

      const setElText = (id, text) => {
        const el = doc.getElementById(id);
        if (el) el.textContent = text;
      };

      setElText('vb-p-title', `${model.name} (${model.sku})`);
      setElText('vb-p-area', `${model.specs?.area || ''}, ${VB_CONTENT[model.id]?.forWhom || ''}`);
      setElText('vb-p-price', formatPrice(pkg.price));
      setElText('vb-p-base-price', formatPrice(basePkg.price));
      const plusOptionEl = doc.getElementById('vb-p-plus-option');
      if (plusOptionEl) plusOptionEl.hidden = !plusPkg;
      if (plusPkg) {
        setElText('vb-p-plus-price', formatPrice(plusPkg.price));
      }
      setElText('vb-p-submit', `Заказать за ${formatPrice(pkg.price)}`);

      doc.querySelectorAll('input[name="vb-p-pkg"]').forEach((input) => {
        input.checked = input.value === modalState.packageId;
      });

      const specsDl = doc.getElementById('vb-p-specs-dl');
      if (specsDl) {
        const rows = [
          ['Площадь', model.specs?.area || ''],
          ['Производительность', `${model.cadr} м³/ч`],
          ['Шум ночью', `${model.noiseDb} дБ`],
          ['Мощность', `${model.powerW} Вт`],
          ['Высота', `${model.heightCm} см`],
          ['Размеры', model.dimensions || ''],
          ['Вес', model.weight || ''],
          ['Экран и датчики', model.specs?.display || '']
        ];
        specsDl.innerHTML = rows
          .map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`)
          .join('');
      }
    }

    function updateProductQueryUrl(modelIdOrNull) {
      if (typeof window === 'undefined' || !window.history || !window.location) return;
      try {
        const url = new URL(window.location.href);
        if (modelIdOrNull) {
          url.searchParams.set('model', modelIdOrNull);
        } else {
          url.searchParams.delete('model');
          url.searchParams.delete('pkg');
          if (/^#(?:model-|product-)?(?:compact|sense|prox)$/.test(url.hash)) {
            url.hash = '';
          }
        }
        window.history.replaceState(null, '', url.pathname + url.search + url.hash);
      } catch (_err) {
        // Игнорируем ограничения history в file:// или изолированных окружениях
      }
    }

    function openProduct(modelId, packageId = 'base') {
      const model = getModelById(modelId);
      if (!model) return;
      modalState.modelId = model.id;
      modalState.packageId = packageId === 'plus' ? 'plus' : 'base';
      modalState.galleryIndex = 0;

      const formWrap = doc.getElementById('vb-p-form-wrap');
      const successBox = doc.getElementById('vb-p-success');
      if (formWrap) formWrap.hidden = false;
      if (successBox) {
        successBox.hidden = true;
        successBox.innerHTML = '';
      }

      renderProductDialog();
      syncProfileInputsToDom();
      updateProductQueryUrl(model.id);
      openDialogModal(doc.getElementById('vb-product'));
      trackViewContent(model, modalState.packageId);
    }

    function openCart() {
      const currentState = cartStore.getState();
      const formWrap = doc.getElementById('vb-cart-checkout');
      const successBox = doc.getElementById('vb-cart-success');
      if (formWrap) formWrap.hidden = currentState.items.length === 0;
      if (successBox) {
        successBox.hidden = true;
        successBox.innerHTML = '';
      }
      renderCart(currentState);
      syncProfileInputsToDom();
      openDialogModal(doc.getElementById('vb-cart'));
      if (currentState.items.length > 0) {
        trackInitiateCheckout(currentState);
      }
    }

    function renderSuccessMarkup({ phone, summaryText, whatsappUrl, doneBtnId }) {
      return `
        <div class="success-box">
          <h3>Заказ принят</h3>
          <p>Мы позвоним на номер ${escapeHtml(phone)} для подтверждения. Звонки с 09:00 до 21:00.</p>
          <p class="success-summary">${escapeHtml(summaryText)}</p>
          <div class="success-actions">
            <a class="btn-outline" href="${escapeHtml(whatsappUrl)}" target="_blank" rel="noopener noreferrer">Открыть чат в WhatsApp</a>
            <button type="button" class="btn-primary" id="${escapeHtml(doneBtnId)}">Готово</button>
          </div>
        </div>
      `;
    }

    function renderCart(state) {
      const cartState = state || cartStore.getState();

      const countBadge = doc.getElementById('vb-cart-count');
      if (countBadge) {
        countBadge.textContent = String(cartState.totalCount);
        countBadge.hidden = cartState.totalCount === 0;
      }

      const listEl = doc.getElementById('vb-cart-items');
      const upsellEl = doc.getElementById('vb-cart-upsell');
      const checkoutEl = doc.getElementById('vb-cart-checkout');
      const successBox = doc.getElementById('vb-cart-success');
      const isShowingSuccess = successBox && !successBox.hidden;

      if (listEl) {
        if (cartState.items.length === 0) {
          const catalogHref = doc.getElementById('vb-models-section') ? '#vb-models-section' : '/#vb-models-section';
          listEl.innerHTML = `
            <div class="cart-empty">
              <p>Корзина пуста</p>
              <a href="${catalogHref}" class="link" id="vb-cart-empty-link">Посмотреть модели</a>
            </div>
          `;
        } else {
          listEl.innerHTML = cartState.items
            .map((item) => {
              const titleLine =
                item.type === 'addon-filter'
                  ? 'Запасной картридж HEPA H13'
                  : item.packageId === 'plus'
                  ? 'Комплект «Плюс»'
                  : 'Комплект «Базовый»';
              return `
                <div class="cart-item" data-cart-key="${escapeHtml(item.key)}">
                  <div class="cart-thumb">${pictureHtml(item.image, item.name)}</div>
                  <div class="cart-info">
                    <div class="cart-head">
                      <strong>${escapeHtml(item.name)}</strong>
                      <button
                        type="button"
                        class="icon-btn"
                        aria-label="Удалить ${escapeHtml(item.name)}"
                        data-cart-rm="${escapeHtml(item.key)}"
                      >
                        <span class="material-symbols-outlined" aria-hidden="true">close</span>
                      </button>
                    </div>
                    <p class="cart-pkg">${escapeHtml(titleLine)}</p>
                    <div class="cart-bottom">
                      <div class="qty-group">
                        <button
                          type="button"
                          class="qty-btn"
                          aria-label="Уменьшить количество ${escapeHtml(item.name)}"
                          data-cart-dec="${escapeHtml(item.key)}"
                        >
                          <span class="material-symbols-outlined" aria-hidden="true">remove</span>
                        </button>
                        <span class="qty-val">${item.qty}</span>
                        <button
                          type="button"
                          class="qty-btn"
                          aria-label="Увеличить количество ${escapeHtml(item.name)}"
                          data-cart-inc="${escapeHtml(item.key)}"
                        >
                          <span class="material-symbols-outlined" aria-hidden="true">add</span>
                        </button>
                      </div>
                      <strong class="cart-line-price">${formatPrice(item.lineTotal)}</strong>
                    </div>
                  </div>
                </div>
              `;
            })
            .join('');
        }
      }

      const hasAddon = cartState.items.some((i) => i.type === 'addon-filter');
      const hasEligiblePurifier = cartState.items.some(
        (i) => i.type === 'purifier' && i.qty > 0 && (getModelById(i.modelId)?.spareFilterStock ?? 1) > 0
      );
      if (upsellEl) {
        upsellEl.hidden = isShowingSuccess || !cartState.hasPurifier || !hasEligiblePurifier || hasAddon;
        const upsellText = doc.getElementById('vb-cart-upsell-text') || upsellEl.querySelector('p');
        if (upsellText) {
          const standalone = cartState.filterStandalonePrice || siteConfig.filterCartridge?.standalonePrice || 1290;
          upsellText.textContent = `Запасной фильтр HEPA H13 за ${formatPrice(cartState.filterUnitPrice)} вместо ${formatNumberOnly(standalone)}`;
        }
      }

      if (checkoutEl && !isShowingSuccess) {
        checkoutEl.hidden = cartState.items.length === 0;
      }

      const totalEl = doc.getElementById('vb-cart-total');
      const submitBtn = doc.getElementById('vb-cart-submit');
      if (totalEl) totalEl.textContent = formatPrice(cartState.totalAmount);
      if (submitBtn) submitBtn.textContent = `Оформить заказ на ${formatPrice(cartState.totalAmount)}`;
    }

    function bindEvents() {
      // Отслеживание кликов по любой кнопке/ссылке WhatsApp
      doc.addEventListener('click', (e) => {
        const waLink =
          e.target && typeof e.target.closest === 'function'
            ? e.target.closest('[data-contact-whatsapp], a[href*="wa.me/"]')
            : null;
        if (!waLink) return;
        let placement = waLink.getAttribute('data-wa-placement') || 'main';
        if (placement === 'main') {
          if (waLink.closest('.site-header')) placement = 'header';
          else if (waLink.closest('#top')) placement = 'hero';
          else if (waLink.closest('#delivery')) placement = 'delivery';
          else if (waLink.closest('#final')) placement = 'final_cta';
          else if (waLink.closest('#vb-mobile-bar')) placement = 'mobile_bar';
          else if (waLink.closest('#vb-p-success, #vb-cart-success')) placement = 'order_success';
        }
        const selectedModel = getModelById(quizState.modelId);
        trackWhatsAppClick(placement, {
          modelName: selectedModel ? selectedModel.name : ''
        });
      });

      // Отслеживание кликов по номеру телефона (GA4 phone_click + Meta Pixel Contact)
      doc.addEventListener('click', (e) => {
        const phoneLink =
          e.target && typeof e.target.closest === 'function'
            ? e.target.closest('[data-contact-phone], a[href^="tel:"]')
            : null;
        if (!phoneLink) return;
        let placement = phoneLink.getAttribute('data-phone-placement') || 'main';
        if (placement === 'main') {
          if (phoneLink.closest('.site-header')) placement = 'header';
          else if (phoneLink.closest('#delivery')) placement = 'delivery';
          else if (phoneLink.closest('#final')) placement = 'final_cta';
          else if (phoneLink.closest('.site-footer')) placement = 'footer';
        }
        trackPhoneClick(placement);
      });

      // Fallback для <details name="vb-faq"> при отсутствии нативной поддержки
      if (typeof HTMLDetailsElement !== 'undefined' && !Object.hasOwn(HTMLDetailsElement.prototype, 'name')) {
        doc.addEventListener(
          'toggle',
          (event) => {
            const details = event.target;
            if (!(details instanceof HTMLDetailsElement) || !details.open || !details.hasAttribute('name')) return;
            const groupName = details.getAttribute('name');
            doc.querySelectorAll(`details[name="${groupName}"]`).forEach((other) => {
              if (other !== details) other.open = false;
            });
          },
          { capture: true }
        );
      }

      // Маска телефона, blur-валидация и сохранение профиля
      doc.querySelectorAll('input[type="tel"]').forEach((input) => {
        input.addEventListener('focus', () => {
          if (!input.value.trim()) {
            input.value = '+996 (';
          }
        });
        input.addEventListener('input', (e) => {
          const formatted = formatKyrgyzPhone(e.target.value);
          e.target.value = formatted;
          e.target.removeAttribute('aria-invalid');
          updatePhoneHint(e.target);
          saveCustomerProfile({ phone: formatted });
        });
        input.addEventListener('blur', (e) => {
          const raw = e.target.value.trim();
          const digits = extractKyrgyzSubscriberDigits(raw);
          if (digits.length > 0 && !isValidKyrgyzPhone(raw)) {
            e.target.setAttribute('aria-invalid', 'true');
          } else {
            e.target.removeAttribute('aria-invalid');
          }
        });
      });

      ['vb-p-name', 'vb-cart-name'].forEach((id) => {
        doc.getElementById(id)?.addEventListener('input', (e) => {
          saveCustomerProfile({ name: e.target.value });
        });
      });

      // Клики по кнопке заказа в каталоге моделей (ссылки «Характеристики» ведут на /compact, /sense, /pro-x)
      doc.getElementById('vb-models')?.addEventListener('click', (e) => {
        const orderBtn = e.target.closest('[data-order]');
        if (orderBtn) {
          openProduct(orderBtn.getAttribute('data-order'), 'base');
        }
      });

      // Кнопки заказа, корзины и переключатель фото на отдельных страницах моделей и фильтров
      doc.addEventListener('click', (e) => {
        if (!e.target || typeof e.target.closest !== 'function') return;

        const thumbBtn = e.target.closest('[data-page-thumb]');
        if (thumbBtn) {
          const galleryEl = thumbBtn.closest('.product-page-gallery');
          const mainMedia = galleryEl?.querySelector('.product-page-main-media');
          const img = mainMedia?.querySelector('img');
          const source = mainMedia?.querySelector('source');
          const newSrc = thumbBtn.getAttribute('data-src');
          const newWebp = thumbBtn.getAttribute('data-webp') || '';
          const newAlt = thumbBtn.getAttribute('data-alt') || '';
          if (img && newSrc) {
            img.src = newSrc;
            if (newAlt) img.alt = newAlt;
          }
          if (source) {
            source.setAttribute('srcset', newWebp);
          }
          galleryEl?.querySelectorAll('[data-page-thumb]').forEach((b) => {
            const active = b === thumbBtn;
            b.classList.toggle('is-active', active);
            b.setAttribute('aria-pressed', active ? 'true' : 'false');
          });
          return;
        }

        const addPurifierBtn = e.target.closest('[data-add-purifier]');
        if (addPurifierBtn) {
          const modelId = addPurifierBtn.getAttribute('data-add-purifier');
          const pkgId = addPurifierBtn.getAttribute('data-pkg') === 'plus' ? 'plus' : 'base';
          const model = getModelById(modelId);
          const pkg = model?.packages?.[pkgId] || model?.packages?.base;
          cartStore.addPurifier(modelId, pkgId, 1);
          if (model) {
            trackAddToCart({
              id: model.sku || model.id,
              name: model.name,
              variant: pkgId,
              price: Number(pkg?.price ?? model.price) || 0,
              quantity: 1
            });
          }
          showToast('Добавлено в корзину');
          return;
        }

        const addFilterBtn = e.target.closest('[data-add-filter]');
        if (addFilterBtn) {
          const variantKey = addFilterBtn.getAttribute('data-add-filter') || 'sense';
          const fc = siteConfig.filterCartridge || {};
          const variant = fc.variants?.[variantKey];
          if (variant && variant.stockCount === 0) {
            const waUrl = buildQuickWhatsAppChatUrl(
              `Здравствуйте! Подскажите, когда будет в наличии сменный фильтр для ${variantKey === 'compact' ? 'AERA Compact' : variantKey}`
            );
            if (typeof window !== 'undefined' && typeof window.open === 'function') {
              window.open(waUrl, '_blank', 'noopener,noreferrer');
            }
            return;
          }
          const nextState = cartStore.addFilterAddon(1);
          trackAddToCart({
            id: variant?.sku || fc.id || 'filter-hepa-h13',
            name: fc.shortName || 'Запасной фильтр HEPA H13',
            variant: variantKey,
            price: Number(variant?.standalonePrice ?? nextState.filterUnitPrice) || 1290,
            quantity: 1
          });
          showToast('Фильтр добавлен в корзину');
          return;
        }

        if (e.target.closest('#vb-models')) return;
        const globalOrderBtn = e.target.closest('[data-order]');
        if (globalOrderBtn) {
          const modelId = globalOrderBtn.getAttribute('data-order');
          const pkgId = globalOrderBtn.getAttribute('data-pkg') === 'plus' ? 'plus' : 'base';
          openProduct(modelId, pkgId);
        }
      });

      // Квиз на 3 вопроса с плавным переходом шагов
      let lastTrustedQuizGestureAt = 0;
      const quizPanelEl = doc.querySelector('.quiz-panel');
      if (quizPanelEl) {
        const markTrustedGesture = (event) => {
          if (event && event.isTrusted) {
            lastTrustedQuizGestureAt = Date.now();
          }
        };
        quizPanelEl.addEventListener('pointerdown', markTrustedGesture);
        quizPanelEl.addEventListener('keydown', markTrustedGesture);
      }

      const isHumanQuizGesture = () => Date.now() - lastTrustedQuizGestureAt < 650;

      const notifyQuizCompletedIfFinal = (step) => {
        if (step === 3) {
          const recModel = getModelById(quizState.modelId);
          trackQuizComplete(recModel ? recModel.name : '');
        }
      };

      const scheduleStepAdvance = (nextStep, isHuman) => {
        clearTimeout(quizAdvanceTimer);
        if (isHuman) {
          renderQuiz({ animateResult: true });
          quizAdvanceTimer = setTimeout(() => {
            quizAdvanceTimer = null;
            quizState.step = nextStep;
            renderQuiz();
            notifyQuizCompletedIfFinal(nextStep);
          }, 170);
        } else {
          quizState.step = nextStep;
          renderQuiz({ immediate: true });
          notifyQuizCompletedIfFinal(nextStep);
        }
      };

      doc.querySelectorAll('input[name="vb-area"]').forEach((input) => {
        const applyArea = () => {
          const areaId = input.value;
          const rec = getRecommendedModel({
            areaId,
            priorityId: quizState.priorityId,
            lastChanged: 'area'
          });
          quizState.areaId = areaId;
          if (rec) {
            quizState.modelId = rec.id;
            quizState.priorityId = rec.priorityId;
            if (!rec.packages?.plus) quizState.packageId = 'base';
            else if (quizState.packageId !== 'base') quizState.packageId = 'plus';
          }
          scheduleStepAdvance(2, isHumanQuizGesture());
        };
        input.addEventListener('change', applyArea);
        input.addEventListener('click', () => {
          if (quizState.step === 1 && input.value === quizState.areaId) {
            applyArea();
          }
        });
      });

      doc.querySelectorAll('input[name="vb-priority"]').forEach((input) => {
        const applyPriority = () => {
          const priorityId = input.value;
          const rec = getRecommendedModel({
            areaId: quizState.areaId,
            priorityId,
            lastChanged: 'priority'
          });
          quizState.priorityId = priorityId;
          if (rec) {
            quizState.modelId = rec.id;
            if (!rec.packages?.plus) quizState.packageId = 'base';
            else if (quizState.packageId !== 'base') quizState.packageId = 'plus';
          }
          scheduleStepAdvance(3, isHumanQuizGesture());
        };
        input.addEventListener('change', applyPriority);
        input.addEventListener('click', () => {
          if (quizState.step === 2 && input.value === quizState.priorityId) {
            applyPriority();
          }
        });
      });

      doc.querySelectorAll('input[name="vb-package"]').forEach((input) => {
        input.addEventListener('change', () => {
          clearTimeout(quizAdvanceTimer);
          quizState.packageId = input.value === 'base' ? 'base' : 'plus';
          quizState.step = 3;
          renderQuiz({ animateResult: isHumanQuizGesture() });
        });
      });

      doc.getElementById('vb-prev')?.addEventListener('click', () => {
        clearTimeout(quizAdvanceTimer);
        quizState.step = Math.max(1, quizState.step - 1);
        renderQuiz();
      });

      doc.getElementById('vb-next')?.addEventListener('click', () => {
        clearTimeout(quizAdvanceTimer);
        const prevStep = quizState.step;
        quizState.step = Math.min(3, quizState.step + 1);
        renderQuiz();
        if (prevStep < 3 && quizState.step === 3) {
          notifyQuizCompletedIfFinal(3);
        }
      });

      doc.getElementById('vb-result-order')?.addEventListener('click', () => {
        openProduct(quizState.modelId, quizState.packageId);
      });

      doc.getElementById('vb-result-cart')?.addEventListener('click', () => {
        const recModel = getModelById(quizState.modelId);
        const recPkg = recModel?.packages?.[quizState.packageId] || recModel?.packages?.base;
        cartStore.addPurifier(quizState.modelId, quizState.packageId, 1);
        if (recModel) {
          trackAddToCart({
            id: recModel.sku || recModel.id,
            name: recModel.name,
            variant: quizState.packageId === 'plus' ? 'plus' : 'base',
            price: Number(recPkg?.price ?? recModel.price) || 0,
            quantity: 1
          });
        }
        showToast('Добавлено в корзину');
      });

      // Модальное окно товара (#vb-product)
      const productDialog = doc.getElementById('vb-product');
      if (productDialog) {
        attachDialogLightDismissFallback(productDialog);
        productDialog.addEventListener('close', () => {
          updateProductQueryUrl(null);
        });
        doc.getElementById('vb-p-close')?.addEventListener('click', () => closeDialogModal(productDialog));

        doc.getElementById('vb-p-thumbs')?.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-p-thumb]');
          if (!btn) return;
          modalState.galleryIndex = Number(btn.getAttribute('data-p-thumb')) || 0;
          renderProductDialog();
        });

        doc.querySelectorAll('input[name="vb-p-pkg"]').forEach((input) => {
          input.addEventListener('change', () => {
            modalState.packageId = input.value === 'plus' ? 'plus' : 'base';
            renderProductDialog();
          });
        });

        doc.getElementById('vb-p-add')?.addEventListener('click', () => {
          const curModel = getModelById(modalState.modelId);
          const curPkg = curModel?.packages?.[modalState.packageId] || curModel?.packages?.base;
          cartStore.addPurifier(modalState.modelId, modalState.packageId, 1);
          if (curModel) {
            trackAddToCart({
              id: curModel.sku || curModel.id,
              name: curModel.name,
              variant: modalState.packageId === 'plus' ? 'plus' : 'base',
              price: Number(curPkg?.price ?? curModel.price) || 0,
              quantity: 1
            });
          }
          showToast('Добавлено в корзину');
        });

        doc.getElementById('vb-p-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const phoneInput = doc.getElementById('vb-p-phone');
          const nameInput = doc.getElementById('vb-p-name');
          const phone = phoneInput ? phoneInput.value.trim() : '';

          if (!isValidKyrgyzPhone(phone)) {
            if (phoneInput) {
              phoneInput.setAttribute('aria-invalid', 'true');
              phoneInput.focus();
            }
            return;
          }

          const customerName = nameInput?.value.trim() || 'Клиент';
          saveCustomerProfile({ name: nameInput?.value || '', phone });

          const model = getModelById(modalState.modelId);
          const pkg = model.packages?.[modalState.packageId] || model.packages?.base;
          const pkgLabel = modalState.packageId === 'plus' ? 'Плюс' : 'Базовый';

          const orderPromise = submitOrder({
            source: 'Вариант B — карточка',
            name: customerName,
            phone,
            modelName: model.name,
            packageName: pkgLabel,
            modelAndPackage: `${model.name} (комплект «${pkgLabel}»)`,
            paymentMethod: 'Предоплата',
            totalAmount: pkg.price
          });

          const result = await orderPromise;
          const formWrap = doc.getElementById('vb-p-form-wrap');
          const successBox = doc.getElementById('vb-p-success');
          if (formWrap) formWrap.hidden = true;
          if (successBox) {
            successBox.innerHTML = renderSuccessMarkup({
              phone,
              summaryText: `${model.name}, комплект «${pkgLabel}», ${formatPrice(pkg.price)}`,
              whatsappUrl: result.whatsappUrl,
              doneBtnId: 'vb-p-done'
            });
            successBox.hidden = false;
            doc.getElementById('vb-p-done')?.addEventListener('click', () => closeDialogModal(productDialog));
          }
        });
      }

      // Корзина (#vb-cart)
      const cartDialog = doc.getElementById('vb-cart');
      if (cartDialog) {
        attachDialogLightDismissFallback(cartDialog);
        doc.getElementById('vb-cart-btn')?.addEventListener('click', () => openCart());
        doc.getElementById('vb-cart-close')?.addEventListener('click', () => closeDialogModal(cartDialog));

        doc.getElementById('vb-cart-items')?.addEventListener('click', (e) => {
          const emptyLink = e.target.closest('#vb-cart-empty-link');
          if (emptyLink) {
            closeDialogModal(cartDialog);
            return;
          }
          const inc = e.target.closest('[data-cart-inc]');
          if (inc) {
            cartStore.updateQty(inc.getAttribute('data-cart-inc'), 1);
            return;
          }
          const dec = e.target.closest('[data-cart-dec]');
          if (dec) {
            cartStore.updateQty(dec.getAttribute('data-cart-dec'), -1);
            return;
          }
          const rm = e.target.closest('[data-cart-rm]');
          if (rm) {
            cartStore.removeItem(rm.getAttribute('data-cart-rm'));
          }
        });

        doc.getElementById('vb-cart-upsell-btn')?.addEventListener('click', () => {
          const nextState = cartStore.addFilterAddon(1);
          trackAddToCart({
            id: siteConfig.filterCartridge?.id || 'filter-hepa-h13',
            name: siteConfig.filterCartridge?.shortName || 'Запасной фильтр HEPA H13',
            variant: nextState.hasPurifier ? 'bundle' : 'standalone',
            price: Number(nextState.filterUnitPrice) || 690,
            quantity: 1
          });
          showToast('Добавлено в корзину');
        });

        doc.getElementById('vb-cart-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const state = cartStore.getState();
          if (state.items.length === 0) return;

          const phoneInput = doc.getElementById('vb-cart-phone');
          const nameInput = doc.getElementById('vb-cart-name');
          const phone = phoneInput ? phoneInput.value.trim() : '';

          if (!isValidKyrgyzPhone(phone)) {
            if (phoneInput) {
              phoneInput.setAttribute('aria-invalid', 'true');
              phoneInput.focus();
            }
            return;
          }

          const customerName = nameInput?.value.trim() || 'Клиент';
          saveCustomerProfile({ name: nameInput?.value || '', phone });

          const summary = cartStore.getOrderSummaryStrings();
          const summaryList = state.items
            .map((item) => {
              if (item.type === 'addon-filter') {
                return `Запасной фильтр HEPA H13 × ${item.qty}`;
              }
              const lbl = item.packageId === 'plus' ? 'Плюс' : 'Базовый';
              return `${item.name}, комплект «${lbl}»${item.qty > 1 ? ` × ${item.qty}` : ''}`;
            })
            .join(', ');

          const orderPromise = submitOrder({
            source: 'Вариант B — корзина',
            name: customerName,
            phone,
            modelName: summary.modelName,
            packageName: summary.packageName,
            modelAndPackage: summary.modelAndPackage,
            paymentMethod: 'Предоплата',
            totalAmount: state.totalAmount
          });

          const result = await orderPromise;
          const formWrap = doc.getElementById('vb-cart-checkout');
          const upsell = doc.getElementById('vb-cart-upsell');
          const successBox = doc.getElementById('vb-cart-success');
          if (formWrap) formWrap.hidden = true;
          if (upsell) upsell.hidden = true;
          if (successBox) {
            successBox.innerHTML = renderSuccessMarkup({
              phone,
              summaryText: `${summaryList}, ${formatPrice(state.totalAmount)}`,
              whatsappUrl: result.whatsappUrl,
              doneBtnId: 'vb-cart-done'
            });
            successBox.hidden = false;
            doc.getElementById('vb-cart-done')?.addEventListener('click', () => closeDialogModal(cartDialog));
          }
        });
      }
    }

    function applyInitialDeepLinks() {
      if (typeof window === 'undefined' || !window.location) return;
      const params = new URLSearchParams(window.location.search || '');
      const hash = (window.location.hash || '').replace(/^#/, '');
      const validIds = new Set(['compact', 'sense', 'prox']);

      const paramModel = params.get('model');
      const hashModelMatch = hash.match(/^(?:model-|product-)?(compact|sense|prox)$/);
      const targetModelId = validIds.has(paramModel)
        ? paramModel
        : hashModelMatch
        ? hashModelMatch[1]
        : null;

      if (targetModelId) {
        const pkgParam = params.get('pkg') === 'plus' ? 'plus' : 'base';
        openProduct(targetModelId, pkgParam);
        return;
      }

      if (params.get('open') === 'quiz' || hash === 'quiz' || hash === 'pick') {
        const pickSection = doc.getElementById('pick');
        if (pickSection && typeof pickSection.scrollIntoView === 'function') {
          pickSection.scrollIntoView({ behavior: 'auto', block: 'start' });
        }
      }
    }

    function initLightweightTelemetry() {
      try {
        if (typeof window === 'undefined' || typeof document === 'undefined' || typeof navigator === 'undefined') {
          return;
        }
        if (!window.location || !/^https?:$/.test(window.location.protocol)) return;

        const sendTelemetry = (payload) => {
          try {
            const json = JSON.stringify(payload);
            if (typeof navigator.sendBeacon === 'function') {
              const blob = new Blob([json], { type: 'application/json' });
              navigator.sendBeacon('/api/collect', blob);
            } else if (typeof fetch === 'function') {
              fetch('/api/collect', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                keepalive: true,
                body: json
              }).catch(() => {});
            }
          } catch (_err) {
            // ignore
          }
        };

        const utm = extractUtmParams();
        let refHost = null;
        try {
          if (document.referrer) {
            refHost = new URL(document.referrer).host || null;
          }
        } catch (_err) {
          refHost = null;
        }
        const w = window.innerWidth || 1280;
        const deviceType = w < 640 ? 'mobile' : w < 1024 ? 'tablet' : 'desktop';
        const pathVal = (window.location.pathname || '/').slice(0, 256);

        sendTelemetry({
          event_type: 'pageview',
          path: pathVal,
          referrer_host: refHost,
          utm_source: utm.utm_source || null,
          utm_medium: utm.utm_medium || null,
          utm_campaign: utm.utm_campaign || null,
          device_type: deviceType
        });

        if (typeof PerformanceObserver !== 'function') return;
        let lcpMs = null;
        let clsVal = 0;
        let inpMs = null;
        let vitalsSent = false;

        try {
          const lcpObs = new PerformanceObserver((list) => {
            const entries = list.getEntries();
            const last = entries[entries.length - 1];
            if (last && Number.isFinite(last.startTime)) lcpMs = Math.round(last.startTime);
          });
          lcpObs.observe({ type: 'largest-contentful-paint', buffered: true });
        } catch (_err) {}

        try {
          const clsObs = new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              if (!entry.hadRecentInput && Number.isFinite(entry.value)) {
                clsVal = Number((clsVal + entry.value).toFixed(4));
              }
            }
          });
          clsObs.observe({ type: 'layout-shift', buffered: true });
        } catch (_err) {}

        try {
          const inpObs = new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              if (Number.isFinite(entry.duration) && entry.duration > (inpMs || 0)) {
                inpMs = Math.round(entry.duration);
              }
            }
          });
          inpObs.observe({ type: 'event', buffered: true, durationThreshold: 40 });
        } catch (_err) {}

        const flushVitals = () => {
          if (vitalsSent) return;
          if (lcpMs === null && clsVal === 0 && inpMs === null) return;
          vitalsSent = true;
          sendTelemetry({
            event_type: 'web_vital',
            path: pathVal,
            utm_source: utm.utm_source || null,
            utm_medium: utm.utm_medium || null,
            utm_campaign: utm.utm_campaign || null,
            device_type: deviceType,
            lcp_ms: lcpMs,
            cls: clsVal,
            inp_ms: inpMs
          });
        };

        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'hidden') flushVitals();
        });
        window.addEventListener('pagehide', flushVitals, { once: true });
      } catch (_err) {
        // ignore
      }
    }

    function trackDedicatedPageViewContent() {
      if (typeof window === 'undefined' || !window.location || !window.location.pathname) return;
      const pathname = String(window.location.pathname).toLowerCase().replace(/\/+$/, '') || '/';
      if (pathname === '/sense' || pathname === '/sense.html') {
        trackViewContent(getModelById('sense'), 'base');
      } else if (pathname === '/pro-x' || pathname === '/pro-x.html') {
        trackViewContent(getModelById('prox'), 'base');
      } else if (pathname === '/compact' || pathname === '/compact.html') {
        trackViewContent(getModelById('compact'), 'base');
      } else if (pathname === '/filters' || pathname === '/filters.html') {
        const fc = siteConfig.filterCartridge || {};
        const price = Number(fc.standalonePrice) || 1290;
        const metaCurrency = siteConfig.META_PIXEL_CURRENCY || 'USD';
        const metaValue = metaCurrency === 'USD' ? convertKgsToMetaUsd(price) : price;
        safeFbqTrack(
          'ViewContent',
          {
            content_ids: [String(fc.id || 'FILTER-AR6662')],
            content_name: String(fc.shortName || 'Запасной фильтр HEPA H13'),
            content_type: 'product',
            value: metaValue,
            currency: metaCurrency,
            kgs_value: price
          },
          generateMetaEventId('vc')
        );
      }
    }

    extractUtmParams();
    bindContactLinks();
    renderPriceRange();
    renderCatalog();
    renderQuiz();
    renderCart(cartStore.getState());
    cartStore.subscribe((state) => {
      renderCart(state);
      persistCartState(state);
    });
    bindEvents();
    syncProfileInputsToDom();
    applyInitialDeepLinks();
    trackDedicatedPageViewContent();
    fetchLiveAirQuality();
    initLightweightTelemetry();

    const api = {
      siteConfig,
      cartStore,
      quizState,
      modalState,
      customerProfile,
      openProduct,
      openCart,
      renderCatalog,
      renderQuiz,
      renderCart,
      fetchLiveAirQuality,
      convertKgsToMetaUsd,
      generateMetaEventId,
      trackWhatsAppClick,
      trackPhoneClick,
      trackViewContent,
      trackAddToCart,
      trackInitiateCheckout,
      trackQuizComplete,
      trackGenerateLead,
      submitOrder
    };

    if (typeof window !== 'undefined') {
      window.__aeraApp = window.__aeraVariantB = api;
    }

    return api;
  }

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => initVariant(document));
    } else {
      initVariant(document);
    }
  }

  return {
    siteConfig,
    initVariant,
    createCartStore,
    escapeHtml,
    extractKyrgyzSubscriberDigits,
    detectKyrgyzOperator,
    formatPrice,
    formatNumberOnly,
    formatKyrgyzPhone,
    isValidKyrgyzPhone,
    calculateCleaningMinutes,
    calculateDailyLiters,
    calculateElectricityCost,
    getModelById,
    getRecommendedModel,
    extractUtmParams,
    buildWhatsAppOrderText,
    buildWhatsAppUrl,
    buildQuickWhatsAppChatUrl,
    buildTelegramPayload,
    buildWhatsAppClickTelegramPayload,
    convertKgsToMetaUsd,
    generateMetaEventId,
    trackWhatsAppClick,
    trackPhoneClick,
    trackViewContent,
    trackAddToCart,
    trackInitiateCheckout,
    trackQuizComplete,
    trackGenerateLead,
    submitOrder
  };
});
