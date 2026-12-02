import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  adMetricsDaily,
  aiReports,
  aqiDaily,
  ga4Daily,
  gscDaily,
  leads,
  sales,
  skuCatalog,
  vercelSnapshots,
  webEvents,
} from "@/db/schema";
import { SKU_DEFAULTS } from "@/db/sku-defaults";

function formatDateOffsetBishkek(daysAgo: number): string {
  const now = new Date(Date.now() + 6 * 3600 * 1000);
  now.setUTCDate(now.getUTCDate() - daysAgo);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`;
}

export async function clearDemoData(): Promise<Record<string, number>> {
  const db = getDb();
  const [sRes, lRes, aRes, g4Res, gscRes, vRes, wRes, aqRes, aiRes] = await Promise.all([
    db.delete(sales).where(eq(sales.isDemo, true)).returning({ id: sales.id }),
    db.delete(leads).where(eq(leads.isDemo, true)).returning({ id: leads.id }),
    db.delete(adMetricsDaily).where(eq(adMetricsDaily.isDemo, true)).returning({ id: adMetricsDaily.id }),
    db.delete(ga4Daily).where(eq(ga4Daily.isDemo, true)).returning({ id: ga4Daily.id }),
    db.delete(gscDaily).where(eq(gscDaily.isDemo, true)).returning({ id: gscDaily.id }),
    db.delete(vercelSnapshots).where(eq(vercelSnapshots.isDemo, true)).returning({ id: vercelSnapshots.id }),
    db.delete(webEvents).where(eq(webEvents.isDemo, true)).returning({ id: webEvents.id }),
    db.delete(aqiDaily).where(eq(aqiDaily.isDemo, true)).returning({ id: aqiDaily.id }),
    db.delete(aiReports).where(eq(aiReports.isDemo, true)).returning({ id: aiReports.id }),
  ]);

  return {
    sales: sRes.length,
    leads: lRes.length,
    adMetricsDaily: aRes.length,
    ga4Daily: g4Res.length,
    gscDaily: gscRes.length,
    vercelSnapshots: vRes.length,
    webEvents: wRes.length,
    aqiDaily: aqRes.length,
    aiReports: aiRes.length,
  };
}

export async function seedDemoData(): Promise<{ days: number; orders: number; leads: number }> {
  const db = getDb();
  await clearDemoData();

  for (const item of SKU_DEFAULTS) {
    await db.insert(skuCatalog).values(item).onConflictDoNothing({ target: skuCatalog.sku });
  }

  const skuMap = new Map(SKU_DEFAULTS.map((s) => [s.sku, s]));
  const districts = ["мкр. Асанбай", "Центр / Филармония", "мкр. Джал", "Южные мкр", "Кызыл-Аскер"];
  const payments = ["MBank", "Optima Pay", "Элкарт / QR", "Наличными при получении"];
  const names = ["Айжан К.", "Бакыт М.", "Тимур А.", "Нургуль С.", "Эрмек Т.", "Азамат Р.", "Мээрим Д."];

  const salesRows: (typeof sales.$inferInsert)[] = [];
  const leadRows: (typeof leads.$inferInsert)[] = [];
  const adRows: (typeof adMetricsDaily.$inferInsert)[] = [];
  const ga4Rows: (typeof ga4Daily.$inferInsert)[] = [];
  const gscRows: (typeof gscDaily.$inferInsert)[] = [];
  const webRows: (typeof webEvents.$inferInsert)[] = [];
  const aqiRows: (typeof aqiDaily.$inferInsert)[] = [];

  let orderCounter = 0;

  for (let daysAgo = 29; daysAgo >= 0; daysAgo--) {
    const d = formatDateOffsetBishkek(daysAgo);
    const wave = Math.sin((29 - daysAgo) * 0.45);
    const aqiVal = Math.round(165 + wave * 55 + ((daysAgo * 13) % 25));
    const pm25Val = Number(((aqiVal - 40) * 0.65).toFixed(1));

    aqiRows.push({
      metricDate: d,
      usAqiMedian: aqiVal,
      usAqiMax: aqiVal + 42,
      pm25Median: String(pm25Val),
      source: "Sensor.Community",
      isDemo: true,
    });

    const fxRate = Number((87.2 + ((29 - daysAgo) % 5) * 0.15).toFixed(2));
    const metaSpend1 = Number((3.1 + ((daysAgo * 7) % 10) * 0.12).toFixed(2));
    const metaSpend2 = Number((1.4 + ((daysAgo * 5) % 8) * 0.08).toFixed(2));
    const metaSpend3 = Number((1.1 + ((daysAgo * 3) % 6) * 0.1).toFixed(2));

    adRows.push(
      {
        metricDate: d,
        platform: "meta_ads",
        campaignId: "cmp_cold_smoke",
        campaignName: "Холодный трафик • Смог Бишкек",
        adsetName: "Широкая 24-55 Бишкек",
        adName: "Reels • 7 сигарет + Дымовой тест",
        spendUsd: String(metaSpend1),
        fxRateUsed: String(fxRate),
        spendKgs: String(Number((metaSpend1 * fxRate).toFixed(2))),
        impressions: 2400 + ((daysAgo * 97) % 600),
        reach: 1950 + ((daysAgo * 71) % 450),
        clicks: 58 + ((daysAgo * 11) % 24),
        ctr: "2.45",
        cpcUsd: "0.052",
        cpmUsd: "1.28",
        leadsCount: 2 + (daysAgo % 3),
        messagingStarted: 3 + (daysAgo % 2),
        purchasesReported: daysAgo % 2 === 0 ? 1 : 2,
        isDemo: true,
      },
      {
        metricDate: d,
        platform: "meta_ads",
        campaignId: "cmp_retarget",
        campaignName: "Тёплый ретаргетинг 30д",
        adsetName: "Смотрели Reels + Сайт",
        adName: "Курьер за 60 мин • Проверка при вас",
        spendUsd: String(metaSpend2),
        fxRateUsed: String(fxRate),
        spendKgs: String(Number((metaSpend2 * fxRate).toFixed(2))),
        impressions: 820 + ((daysAgo * 53) % 240),
        reach: 640 + ((daysAgo * 41) % 180),
        clicks: 24 + (daysAgo % 11),
        ctr: "2.95",
        cpcUsd: "0.049",
        cpmUsd: "1.71",
        leadsCount: 1 + (daysAgo % 2),
        messagingStarted: 1,
        purchasesReported: 1,
        isDemo: true,
      },
      {
        metricDate: d,
        platform: "meta_ads",
        campaignId: "cmp_cold_kg",
        campaignName: "Кыргызча • Частный сектор",
        adsetName: "Нижняя зона + Жилмассивы",
        adName: "Печной дым • Стоп-лосс тест",
        spendUsd: String(metaSpend3),
        fxRateUsed: String(fxRate),
        spendKgs: String(Number((metaSpend3 * fxRate).toFixed(2))),
        impressions: 910 + ((daysAgo * 37) % 220),
        reach: 780,
        clicks: 11 + (daysAgo % 5),
        ctr: "1.18",
        cpcUsd: "0.098",
        cpmUsd: "1.25",
        leadsCount: daysAgo % 4 === 0 ? 1 : 0,
        messagingStarted: 0,
        purchasesReported: 0,
        isDemo: true,
      },
    );

    if (daysAgo % 5 === 0) {
      adRows.push({
        metricDate: d,
        platform: "lalafo",
        campaignId: "lalafo_vip",
        campaignName: "Lalafo VIP Поднятия",
        adsetName: "Бишкек",
        adName: "Пакет VIP на 3 модели",
        spendUsd: "0",
        fxRateUsed: String(fxRate),
        spendKgs: "450.00",
        impressions: 620,
        reach: 510,
        clicks: 34,
        ctr: "5.48",
        leadsCount: 2,
        isDemo: true,
      });
    }

    ga4Rows.push(
      {
        metricDate: d,
        sourceMedium: "ig / paid",
        campaign: "cmp_cold_smoke",
        sessions: 74 + ((daysAgo * 13) % 35),
        users: 64 + ((daysAgo * 11) % 28),
        newUsers: 58,
        engagedSessions: 52,
        avgSessionSec: "96.40",
        pageviews: 138,
        viewItem: 28 + (daysAgo % 9),
        addToCart: 10 + (daysAgo % 5),
        quizComplete: 8 + (daysAgo % 4),
        generateLead: 3 + (daysAgo % 2),
        whatsappClick: 4 + (daysAgo % 3),
        phoneClick: 1,
        isDemo: true,
      },
      {
        metricDate: d,
        sourceMedium: "google / organic",
        campaign: "(organic)",
        sessions: 22 + (daysAgo % 12),
        users: 19 + (daysAgo % 10),
        newUsers: 17,
        engagedSessions: 17,
        avgSessionSec: "132.10",
        pageviews: 49,
        viewItem: 11 + (daysAgo % 5),
        addToCart: 4 + (daysAgo % 3),
        quizComplete: 3,
        generateLead: 1 + (daysAgo % 2),
        whatsappClick: 2,
        phoneClick: 1,
        isDemo: true,
      },
    );

    const gscSamples = [
      { query: "очиститель воздуха бишкек", page: "/", clicks: 6 + (daysAgo % 5), impressions: 95 + (daysAgo % 40), pos: "4.8" },
      { query: "hepa h13 очиститель купить бишкек", page: "/", clicks: 3 + (daysAgo % 4), impressions: 68 + (daysAgo % 25), pos: "6.4" },
      { query: "очиститель от смога бишкек цена", page: "/quiz.html", clicks: 2 + (daysAgo % 3), impressions: 74 + (daysAgo % 30), pos: "8.9" },
      { query: "aera sense бишкек", page: "/", clicks: 4 + (daysAgo % 3), impressions: 32 + (daysAgo % 15), pos: "2.3" },
    ];
    for (const q of gscSamples) {
      gscRows.push({
        metricDate: d,
        query: q.query,
        page: q.page,
        clicks: q.clicks,
        impressions: q.impressions,
        ctr: (q.clicks / q.impressions).toFixed(4),
        position: q.pos,
        isDemo: true,
      });
    }

    for (let v = 0; v < 4; v++) {
      webRows.push({
        eventDate: d,
        eventType: v === 0 ? "web_vital" : "pageview",
        path: v === 3 ? "/quiz.html" : "/",
        referrerHost: v % 2 === 0 ? "l.instagram.com" : "www.google.com",
        utmSource: v % 2 === 0 ? "ig" : "google",
        utmMedium: v % 2 === 0 ? "paid" : "organic",
        utmCampaign: v % 2 === 0 ? "cmp_cold_smoke" : null,
        deviceType: v === 2 ? "desktop" : "mobile",
        lcpMs: v === 0 ? 1650 + ((daysAgo * 43) % 450) : null,
        cls: v === 0 ? "0.0240" : null,
        inpMs: v === 0 ? 92 + (daysAgo % 35) : null,
        isDemo: true,
      });
    }

    // Дневные продажи (выше в дни высокого AQI)
    const dailyOrders = aqiVal >= 190 ? 3 : aqiVal >= 150 ? 2 : 1;
    for (let o = 0; o < dailyOrders; o++) {
      orderCounter++;
      const orderGroupId = `demo-ord-${d}-${o + 1}`;
      const channelPool = ["meta_ads", "instagram_organic", "google_seo", "lalafo", "whatsapp"];
      const ch = channelPool[(daysAgo + o) % channelPool.length];
      const skuPool = ["AR-6662-PLUS", "AR-6662", "AR-6614", "AR-669-PLUS", "AR-669"];
      const mainSku = skuPool[(daysAgo + o * 2) % skuPool.length];
      const skuInfo = skuMap.get(mainSku)!;

      const unitPrice = Number(skuInfo.listPriceKgs);
      const unitCogs = Number(skuInfo.cogsKgs);
      const delivery = Number(skuInfo.defaultDeliveryKgs);
      const netProfit = unitPrice - unitCogs - delivery;

      salesRows.push({
        orderGroupId,
        saleDate: d,
        sku: skuInfo.sku,
        productName: skuInfo.name,
        packageType: skuInfo.packageType,
        quantity: 1,
        unitPriceKgs: unitPrice.toFixed(2),
        discountKgs: "0.00",
        totalRevenueKgs: unitPrice.toFixed(2),
        unitCogsKgs: unitCogs.toFixed(2),
        deliveryCostKgs: delivery.toFixed(2),
        otherCostKgs: "0.00",
        netProfitKgs: netProfit.toFixed(2),
        channel: ch,
        utmCampaign: ch === "meta_ads" ? "cmp_cold_smoke" : null,
        district: districts[(daysAgo + o) % districts.length],
        paymentMethod: payments[(daysAgo + o) % payments.length],
        status: "completed",
        customerNote: "Демо-заказ",
        isDemo: true,
      });

      // Каждый 4-й заказ мульти-позиционный (+ дополнительный фильтр к прибору)
      if (orderCounter % 4 === 0 && mainSku === "AR-6662") {
        const filterSku = skuMap.get("FILTER-AR6662")!;
        const fPrice = 690;
        const fCogs = Number(filterSku.cogsKgs);
        salesRows.push({
          orderGroupId,
          saleDate: d,
          sku: filterSku.sku,
          productName: filterSku.name,
          packageType: "filter",
          quantity: 1,
          unitPriceKgs: fPrice.toFixed(2),
          discountKgs: "0.00",
          totalRevenueKgs: fPrice.toFixed(2),
          unitCogsKgs: fCogs.toFixed(2),
          deliveryCostKgs: "0.00",
          otherCostKgs: "0.00",
          netProfitKgs: (fPrice - fCogs).toFixed(2),
          channel: ch,
          utmCampaign: ch === "meta_ads" ? "cmp_cold_smoke" : null,
          district: districts[(daysAgo + o) % districts.length],
          paymentMethod: payments[(daysAgo + o) % payments.length],
          status: "completed",
          customerNote: "Допродажа фильтра в том же заказе",
          isDemo: true,
        });
      }

      leadRows.push({
        leadDate: d,
        sourceChannel: ch,
        formSource: o === 0 ? "Квиз подбора" : "Карточка товара",
        customerName: names[(daysAgo + o) % names.length],
        phone: `+996 (555) ${String(10 + ((daysAgo + o) % 80)).padStart(2, "0")}-${String(20 + o).padStart(2, "0")}-44`,
        district: districts[(daysAgo + o) % districts.length],
        sku: skuInfo.sku,
        modelName: skuInfo.name,
        packageName: skuInfo.packageType === "plus" ? "Плюс" : "Базовый",
        quotedAmountKgs: unitPrice.toFixed(2),
        paymentMethod: payments[(daysAgo + o) % payments.length],
        utmSource: ch === "meta_ads" ? "ig" : ch === "google_seo" ? "google" : ch,
        utmMedium: ch === "meta_ads" ? "paid" : "organic",
        utmCampaign: ch === "meta_ads" ? "cmp_cold_smoke" : null,
        status: "won",
        saleGroupId: orderGroupId,
        isDemo: true,
      });
    }

    // Незакрытый лид для воронки
    if (daysAgo <= 4) {
      leadRows.push({
        leadDate: d,
        sourceChannel: "meta_ads",
        formSource: "Быстрый заказ",
        customerName: names[(daysAgo + 3) % names.length],
        phone: `+996 (700) ${String(31 + daysAgo).padStart(2, "0")}-45-12`,
        district: districts[daysAgo % districts.length],
        sku: "AR-6662-PLUS",
        modelName: "AERA Sense",
        packageName: "Плюс",
        quotedAmountKgs: "6180.00",
        paymentMethod: "MBank",
        utmSource: "ig",
        utmMedium: "paid",
        utmCampaign: "cmp_cold_smoke",
        status: daysAgo === 0 ? "new" : "contacted",
        isDemo: true,
      });
    }
  }

  const vercelRows: (typeof vercelSnapshots.$inferInsert)[] = [
    {
      snapshotDate: formatDateOffsetBishkek(1),
      deploymentId: "dpl_demo_latest",
      state: "READY",
      url: "aera-kg.vercel.app",
      commitSha: "a1b2c3d",
      commitMessage: "feat: live AQI + telemetry",
      buildDurationMs: 14200,
      errorCount: 0,
      isDemo: true,
    },
    {
      snapshotDate: formatDateOffsetBishkek(6),
      deploymentId: "dpl_demo_prev",
      state: "READY",
      url: "aera-kg.vercel.app",
      commitSha: "9f8e7d6",
      commitMessage: "fix: whatsapp click tracking",
      buildDurationMs: 12800,
      errorCount: 0,
      isDemo: true,
    },
  ];

  await db.insert(aqiDaily).values(aqiRows);
  await db.insert(adMetricsDaily).values(adRows);
  await db.insert(ga4Daily).values(ga4Rows);
  await db.insert(gscDaily).values(gscRows);
  await db.insert(webEvents).values(webRows);
  await db.insert(sales).values(salesRows);
  await db.insert(leads).values(leadRows);
  await db.insert(vercelSnapshots).values(vercelRows);
  await db.insert(aiReports).values({
    periodFrom: formatDateOffsetBishkek(29),
    periodTo: formatDateOffsetBishkek(0),
    reportType: "demo_preview",
    modelUsed: "gemini-4-hydrogen",
    title: "Сводка за 30 дней (демо-режим)",
    markdownBody:
      "### Ключевые наблюдения\n- **AERA Sense (Плюс + фильтр)** даёт наибольший вклад в чистую прибыль.\n- В дни с **AQI > 190** конверсия в заказ вырастает в среднем на 35–45%.\n- Объявление *«Печной дым • Стоп-лосс тест»* имеет повышенный CPL (> 160 сом) — стоит заменить креатив.",
    highlightsJson: {
      topChannel: "meta_ads",
      stopLossAd: "Печной дым • Стоп-лосс тест",
    },
    isDemo: true,
  });

  return {
    days: 30,
    orders: orderCounter,
    leads: leadRows.length,
  };
}
