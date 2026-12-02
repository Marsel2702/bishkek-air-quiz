export interface SkuSeedItem {
  sku: string;
  modelId: string;
  name: string;
  packageType: "base" | "plus" | "filter";
  listPriceKgs: string;
  cogsKgs: string;
  defaultDeliveryKgs: string;
  stockCount: number;
  active: boolean;
}

// Актуальные цены из корневого siteConfig.js; себестоимость (cogsKgs) легко редактируется в разделе «SKU и Себестоимость»
export const SKU_DEFAULTS: SkuSeedItem[] = [
  {
    sku: "AR-6614",
    modelId: "compact",
    name: "AERA Compact (Базовый)",
    packageType: "base",
    listPriceKgs: "3990.00",
    cogsKgs: "2150.00",
    defaultDeliveryKgs: "200.00",
    stockCount: 4,
    active: true,
  },
  {
    sku: "AR-6662",
    modelId: "sense",
    name: "AERA Sense (Базовый)",
    packageType: "base",
    listPriceKgs: "5490.00",
    cogsKgs: "2850.00",
    defaultDeliveryKgs: "200.00",
    stockCount: 12,
    active: true,
  },
  {
    sku: "AR-6662-PLUS",
    modelId: "sense",
    name: "AERA Sense (Плюс + запасной фильтр)",
    packageType: "plus",
    listPriceKgs: "6180.00",
    cogsKgs: "3190.00",
    defaultDeliveryKgs: "200.00",
    stockCount: 8,
    active: true,
  },
  {
    sku: "AR-669",
    modelId: "prox",
    name: "AERA Pro X (Базовый)",
    packageType: "base",
    listPriceKgs: "7990.00",
    cogsKgs: "4200.00",
    defaultDeliveryKgs: "250.00",
    stockCount: 3,
    active: true,
  },
  {
    sku: "AR-669-PLUS",
    modelId: "prox",
    name: "AERA Pro X (Плюс + запасной фильтр)",
    packageType: "plus",
    listPriceKgs: "8780.00",
    cogsKgs: "4580.00",
    defaultDeliveryKgs: "250.00",
    stockCount: 2,
    active: true,
  },
  {
    sku: "FILTER-AR6614",
    modelId: "compact",
    name: "Картридж HEPA H13 для AERA Compact",
    packageType: "filter",
    listPriceKgs: "1190.00",
    cogsKgs: "320.00",
    defaultDeliveryKgs: "150.00",
    stockCount: 0,
    active: true,
  },
  {
    sku: "FILTER-AR6662",
    modelId: "sense",
    name: "Картридж HEPA H13 для AERA Sense",
    packageType: "filter",
    listPriceKgs: "1290.00",
    cogsKgs: "340.00",
    defaultDeliveryKgs: "150.00",
    stockCount: 8,
    active: true,
  },
  {
    sku: "FILTER-AR669-360",
    modelId: "prox",
    name: "Картридж 360° HEPA H13 для AERA Pro X",
    packageType: "filter",
    listPriceKgs: "1490.00",
    cogsKgs: "380.00",
    defaultDeliveryKgs: "150.00",
    stockCount: 2,
    active: true,
  },
];

export const DEFAULT_APP_SETTINGS: Record<string, unknown> = {
  usd_kgs_rate: 87.5,
  ai_model: "gemini-4-hydrogen",
  cpl_stop_loss_kgs: 160,
  telegram_digest_enabled: false,
};
