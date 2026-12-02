export interface SaleLineInput {
  quantity: number;
  unitPriceKgs: number;
  discountKgs?: number;
  unitCogsKgs: number;
  deliveryCostKgs?: number;
  otherCostKgs?: number;
}

export interface SaleLineComputed {
  quantity: number;
  unitPriceKgs: number;
  discountKgs: number;
  totalRevenueKgs: number;
  unitCogsKgs: number;
  deliveryCostKgs: number;
  otherCostKgs: number;
  netProfitKgs: number;
}

export interface SaleRecordLike {
  orderGroupId: string;
  saleDate: string;
  sku: string;
  productName: string;
  quantity: number;
  totalRevenueKgs: number | string;
  unitCogsKgs: number | string;
  deliveryCostKgs: number | string;
  otherCostKgs: number | string;
  netProfitKgs: number | string;
  channel: string;
  status: string;
}

export interface OrderAggregateResult {
  orders: number;
  unitsSold: number;
  revenueKgs: number;
  cogsKgs: number;
  fulfillmentKgs: number;
  grossProfitKgs: number;
  avgOrderValueKgs: number;
  marginPct: number;
}

export function round2(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function calculateLineItem(input: SaleLineInput): SaleLineComputed {
  const quantity = Math.max(1, Math.round(Number(input.quantity) || 1));
  const unitPriceKgs = Math.max(0, Number(input.unitPriceKgs) || 0);
  const discountKgs = Math.max(0, Number(input.discountKgs) || 0);
  const unitCogsKgs = Math.max(0, Number(input.unitCogsKgs) || 0);
  const deliveryCostKgs = Math.max(0, Number(input.deliveryCostKgs) || 0);
  const otherCostKgs = Math.max(0, Number(input.otherCostKgs) || 0);

  const totalRevenueKgs = round2(Math.max(0, unitPriceKgs * quantity - discountKgs));
  const netProfitKgs = round2(
    totalRevenueKgs - unitCogsKgs * quantity - deliveryCostKgs - otherCostKgs,
  );

  return {
    quantity,
    unitPriceKgs: round2(unitPriceKgs),
    discountKgs: round2(discountKgs),
    totalRevenueKgs,
    unitCogsKgs: round2(unitCogsKgs),
    deliveryCostKgs: round2(deliveryCostKgs),
    otherCostKgs: round2(otherCostKgs),
    netProfitKgs,
  };
}

export function aggregateSalesOrders(rows: SaleRecordLike[]): OrderAggregateResult {
  const groupIds = new Set<string>();
  let unitsSold = 0;
  let revenueKgs = 0;
  let cogsKgs = 0;
  let fulfillmentKgs = 0;
  let grossProfitKgs = 0;

  for (const row of rows) {
    if (row.status !== "completed") continue;
    groupIds.add(row.orderGroupId);
    const qty = Math.max(0, Number(row.quantity) || 0);
    unitsSold += qty;
    revenueKgs += Number(row.totalRevenueKgs) || 0;
    cogsKgs += (Number(row.unitCogsKgs) || 0) * qty;
    fulfillmentKgs += (Number(row.deliveryCostKgs) || 0) + (Number(row.otherCostKgs) || 0);
    grossProfitKgs += Number(row.netProfitKgs) || 0;
  }

  const orders = groupIds.size;
  const roundedRevenue = round2(revenueKgs);
  const roundedProfit = round2(grossProfitKgs);

  return {
    orders,
    unitsSold,
    revenueKgs: roundedRevenue,
    cogsKgs: round2(cogsKgs),
    fulfillmentKgs: round2(fulfillmentKgs),
    grossProfitKgs: roundedProfit,
    avgOrderValueKgs: orders > 0 ? round2(roundedRevenue / orders) : 0,
    marginPct: roundedRevenue > 0 ? Math.round((roundedProfit / roundedRevenue) * 1000) / 10 : 0,
  };
}

export function computeMarketingRoi(params: {
  revenueKgs: number;
  grossProfitKgs: number;
  adSpendKgs: number;
  orders: number;
}) {
  const revenue = Number(params.revenueKgs) || 0;
  const grossProfit = Number(params.grossProfitKgs) || 0;
  const adSpend = Number(params.adSpendKgs) || 0;
  const orders = Number(params.orders) || 0;
  const netProfitAfterAds = round2(grossProfit - adSpend);

  return {
    netProfitAfterAdsKgs: netProfitAfterAds,
    cacKgs: orders > 0 ? round2(adSpend / orders) : null,
    roas: adSpend > 0 ? round2(revenue / adSpend) : null,
    romiPct: adSpend > 0 ? Math.round(((grossProfit - adSpend) / adSpend) * 1000) / 10 : null,
  };
}

export function computeDeltaPct(current: number, previous: number): number | null {
  if (!Number.isFinite(previous) || previous === 0) {
    return current > 0 ? 100 : null;
  }
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}

export function getBishkekTodayIso(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + 6 * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

export function addDaysIso(dateIso: string, deltaDays: number): string {
  const d = new Date(`${dateIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function resolveDateRange(fromParam?: string | null, toParam?: string | null): {
  from: string;
  to: string;
  prevFrom: string;
  prevTo: string;
  days: number;
} {
  const isoRe = /^\d{4}-\d{2}-\d{2}$/;
  const today = getBishkekTodayIso();
  const to = toParam && isoRe.test(toParam) ? toParam : today;
  const defaultFrom = addDaysIso(to, -29);
  let from = fromParam && isoRe.test(fromParam) ? fromParam : defaultFrom;
  if (from > to) from = to;

  const msPerDay = 86_400_000;
  const diffDays =
    Math.max(1, Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / msPerDay) + 1);
  const prevTo = addDaysIso(from, -1);
  const prevFrom = addDaysIso(prevTo, -(diffDays - 1));

  return { from, to, prevFrom, prevTo, days: diffDays };
}

export const CHANNEL_LABELS: Record<string, string> = {
  meta_ads: "Meta Ads (FB/IG)",
  instagram_organic: "Instagram Органика",
  whatsapp: "WhatsApp",
  lalafo: "Lalafo.kg",
  google_seo: "Google Поиск (SEO)",
  direct: "Прямой заход / Сайт",
  blogger: "Блогеры / Бартер",
  referral: "Реферал / Сосед",
  b2b: "B2B Клиенты",
  other: "Прочее",
};

export function formatChannelLabel(channel: string): string {
  return CHANNEL_LABELS[channel] || channel;
}
