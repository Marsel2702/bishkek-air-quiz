import test from "node:test";
import assert from "node:assert/strict";
import {
  aggregateSalesOrders,
  calculateLineItem,
  computeDeltaPct,
  computeMarketingRoi,
  resolveDateRange,
} from "../src/lib/analytics/metrics";

test("calculateLineItem computes revenue and net profit accurately", () => {
  const line = calculateLineItem({
    quantity: 2,
    unitPriceKgs: 5490,
    discountKgs: 200,
    unitCogsKgs: 2850,
    deliveryCostKgs: 200,
    otherCostKgs: 0,
  });

  assert.equal(line.totalRevenueKgs, 10780);
  assert.equal(line.netProfitKgs, 4880);
});

test("aggregateSalesOrders deduplicates multi-item orders by orderGroupId for order count & CAC", () => {
  const rows = [
    {
      orderGroupId: "ord-20261202-a1",
      saleDate: "2026-12-02",
      sku: "AR-6662",
      productName: "AERA Sense (Базовый)",
      quantity: 1,
      totalRevenueKgs: "5490.00",
      unitCogsKgs: "2850.00",
      deliveryCostKgs: "200.00",
      otherCostKgs: "0.00",
      netProfitKgs: "2440.00",
      channel: "meta_ads",
      status: "completed",
    },
    {
      orderGroupId: "ord-20261202-a1",
      saleDate: "2026-12-02",
      sku: "FILTER-AR6662",
      productName: "Картридж HEPA H13",
      quantity: 1,
      totalRevenueKgs: "690.00",
      unitCogsKgs: "340.00",
      deliveryCostKgs: "0.00",
      otherCostKgs: "0.00",
      netProfitKgs: "350.00",
      channel: "meta_ads",
      status: "completed",
    },
    {
      orderGroupId: "ord-20261202-b2",
      saleDate: "2026-12-02",
      sku: "AR-6614",
      productName: "AERA Compact",
      quantity: 1,
      totalRevenueKgs: "3990.00",
      unitCogsKgs: "2150.00",
      deliveryCostKgs: "200.00",
      otherCostKgs: "0.00",
      netProfitKgs: "1640.00",
      channel: "meta_ads",
      status: "cancelled",
    },
  ];

  const agg = aggregateSalesOrders(rows);
  assert.equal(agg.orders, 1);
  assert.equal(agg.unitsSold, 2);
  assert.equal(agg.revenueKgs, 6180);
  assert.equal(agg.grossProfitKgs, 2790);
  assert.equal(agg.avgOrderValueKgs, 6180);

  const roi = computeMarketingRoi({
    revenueKgs: agg.revenueKgs,
    grossProfitKgs: agg.grossProfitKgs,
    adSpendKgs: 1000,
    orders: agg.orders,
  });
  assert.equal(roi.cacKgs, 1000);
  assert.equal(roi.roas, 6.18);
  assert.equal(roi.romiPct, 179);
  assert.equal(roi.netProfitAfterAdsKgs, 1790);
});

test("computeDeltaPct & resolveDateRange handle edge cases cleanly", () => {
  assert.equal(computeDeltaPct(150, 100), 50);
  assert.equal(computeDeltaPct(50, 0), 100);
  assert.equal(computeDeltaPct(0, 0), null);

  const r = resolveDateRange("2026-11-01", "2026-11-10");
  assert.equal(r.days, 10);
  assert.equal(r.prevTo, "2026-10-31");
  assert.equal(r.prevFrom, "2026-10-22");
});
