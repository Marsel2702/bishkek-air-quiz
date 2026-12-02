import {
  pgTable,
  serial,
  text,
  integer,
  numeric,
  boolean,
  date,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const skuCatalog = pgTable("sku_catalog", {
  sku: text("sku").primaryKey(),
  modelId: text("model_id").notNull(),
  name: text("name").notNull(),
  packageType: text("package_type").notNull(), // 'base' | 'plus' | 'filter'
  listPriceKgs: numeric("list_price_kgs", { precision: 12, scale: 2 }).notNull(),
  cogsKgs: numeric("cogs_kgs", { precision: 12, scale: 2 }).notNull().default("0"),
  defaultDeliveryKgs: numeric("default_delivery_kgs", { precision: 12, scale: 2 })
    .notNull()
    .default("200"),
  stockCount: integer("stock_count").notNull().default(0),
  active: boolean("active").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  valueJson: jsonb("value_json").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const leads = pgTable(
  "leads",
  {
    id: serial("id").primaryKey(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    leadDate: date("lead_date").notNull(),
    sourceChannel: text("source_channel").notNull().default("direct"),
    formSource: text("form_source").notNull().default("Сайт"),
    customerName: text("customer_name"),
    phone: text("phone"),
    district: text("district"),
    sku: text("sku"),
    modelName: text("model_name"),
    packageName: text("package_name"),
    quotedAmountKgs: numeric("quoted_amount_kgs", { precision: 12, scale: 2 }),
    paymentMethod: text("payment_method"),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    utmContent: text("utm_content"),
    utmTerm: text("utm_term"),
    status: text("status").notNull().default("new"), // 'new' | 'contacted' | 'won' | 'lost'
    saleGroupId: text("sale_group_id"),
    notes: text("notes"),
    isDemo: boolean("is_demo").notNull().default(false),
  },
  (table) => [
    index("idx_leads_date_demo").on(table.leadDate, table.isDemo),
    index("idx_leads_status_demo").on(table.status, table.isDemo),
  ],
);

export const sales = pgTable(
  "sales",
  {
    id: serial("id").primaryKey(),
    orderGroupId: text("order_group_id").notNull(),
    saleDate: date("sale_date").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    sku: text("sku").notNull(),
    productName: text("product_name").notNull(),
    packageType: text("package_type").notNull().default("base"),
    quantity: integer("quantity").notNull().default(1),
    unitPriceKgs: numeric("unit_price_kgs", { precision: 12, scale: 2 }).notNull(),
    discountKgs: numeric("discount_kgs", { precision: 12, scale: 2 }).notNull().default("0"),
    totalRevenueKgs: numeric("total_revenue_kgs", { precision: 12, scale: 2 }).notNull(),
    unitCogsKgs: numeric("unit_cogs_kgs", { precision: 12, scale: 2 }).notNull().default("0"),
    deliveryCostKgs: numeric("delivery_cost_kgs", { precision: 12, scale: 2 })
      .notNull()
      .default("0"),
    otherCostKgs: numeric("other_cost_kgs", { precision: 12, scale: 2 }).notNull().default("0"),
    netProfitKgs: numeric("net_profit_kgs", { precision: 12, scale: 2 }).notNull(),
    channel: text("channel").notNull().default("direct"),
    utmCampaign: text("utm_campaign"),
    district: text("district"),
    paymentMethod: text("payment_method").notNull().default("MBank"),
    status: text("status").notNull().default("completed"), // 'completed' | 'refunded' | 'cancelled'
    leadId: integer("lead_id"),
    customerNote: text("customer_note"),
    isDemo: boolean("is_demo").notNull().default(false),
  },
  (table) => [
    index("idx_sales_date_demo").on(table.saleDate, table.isDemo),
    index("idx_sales_order_group").on(table.orderGroupId),
    index("idx_sales_channel_date").on(table.channel, table.saleDate),
  ],
);

export const adMetricsDaily = pgTable(
  "ad_metrics_daily",
  {
    id: serial("id").primaryKey(),
    metricDate: date("metric_date").notNull(),
    platform: text("platform").notNull(), // 'meta_ads' | 'lalafo' | 'bloggers' | 'other'
    campaignId: text("campaign_id").notNull().default(""),
    campaignName: text("campaign_name").notNull().default(""),
    adsetName: text("adset_name").notNull().default(""),
    adName: text("ad_name").notNull().default(""),
    spendUsd: numeric("spend_usd", { precision: 12, scale: 4 }).notNull().default("0"),
    fxRateUsed: numeric("fx_rate_used", { precision: 10, scale: 4 }).notNull().default("87.5"),
    spendKgs: numeric("spend_kgs", { precision: 12, scale: 2 }).notNull().default("0"),
    impressions: integer("impressions").notNull().default(0),
    reach: integer("reach").notNull().default(0),
    clicks: integer("clicks").notNull().default(0),
    ctr: numeric("ctr", { precision: 8, scale: 4 }).notNull().default("0"),
    cpcUsd: numeric("cpc_usd", { precision: 10, scale: 4 }).notNull().default("0"),
    cpmUsd: numeric("cpm_usd", { precision: 10, scale: 4 }).notNull().default("0"),
    leadsCount: integer("leads_count").notNull().default(0),
    messagingStarted: integer("messaging_started").notNull().default(0),
    purchasesReported: integer("purchases_reported").notNull().default(0),
    rawJson: jsonb("raw_json"),
    isDemo: boolean("is_demo").notNull().default(false),
  },
  (table) => [
    uniqueIndex("uq_ad_metrics_daily").on(
      table.metricDate,
      table.platform,
      table.campaignId,
      table.adName,
      table.isDemo,
    ),
    index("idx_ad_metrics_date_demo").on(table.metricDate, table.isDemo),
  ],
);

export const ga4Daily = pgTable(
  "ga4_daily",
  {
    id: serial("id").primaryKey(),
    metricDate: date("metric_date").notNull(),
    sourceMedium: text("source_medium").notNull().default("(direct) / (none)"),
    campaign: text("campaign").notNull().default("(not set)"),
    sessions: integer("sessions").notNull().default(0),
    users: integer("users").notNull().default(0),
    newUsers: integer("new_users").notNull().default(0),
    engagedSessions: integer("engaged_sessions").notNull().default(0),
    avgSessionSec: numeric("avg_session_sec", { precision: 10, scale: 2 }).notNull().default("0"),
    pageviews: integer("pageviews").notNull().default(0),
    viewItem: integer("view_item").notNull().default(0),
    addToCart: integer("add_to_cart").notNull().default(0),
    quizComplete: integer("quiz_complete").notNull().default(0),
    generateLead: integer("generate_lead").notNull().default(0),
    whatsappClick: integer("whatsapp_click").notNull().default(0),
    phoneClick: integer("phone_click").notNull().default(0),
    isDemo: boolean("is_demo").notNull().default(false),
  },
  (table) => [
    uniqueIndex("uq_ga4_daily").on(
      table.metricDate,
      table.sourceMedium,
      table.campaign,
      table.isDemo,
    ),
    index("idx_ga4_date_demo").on(table.metricDate, table.isDemo),
  ],
);

export const gscDaily = pgTable(
  "gsc_daily",
  {
    id: serial("id").primaryKey(),
    metricDate: date("metric_date").notNull(),
    query: text("query").notNull(),
    page: text("page").notNull().default("/"),
    clicks: integer("clicks").notNull().default(0),
    impressions: integer("impressions").notNull().default(0),
    ctr: numeric("ctr", { precision: 8, scale: 5 }).notNull().default("0"),
    position: numeric("position", { precision: 8, scale: 2 }).notNull().default("0"),
    isDemo: boolean("is_demo").notNull().default(false),
  },
  (table) => [
    uniqueIndex("uq_gsc_daily").on(table.metricDate, table.query, table.page, table.isDemo),
    index("idx_gsc_date_demo").on(table.metricDate, table.isDemo),
  ],
);

export const vercelSnapshots = pgTable(
  "vercel_snapshots",
  {
    id: serial("id").primaryKey(),
    snapshotDate: date("snapshot_date").notNull(),
    deploymentId: text("deployment_id").notNull(),
    state: text("state").notNull(),
    url: text("url"),
    commitSha: text("commit_sha"),
    commitMessage: text("commit_message"),
    buildDurationMs: integer("build_duration_ms"),
    errorCount: integer("error_count").notNull().default(0),
    rawJson: jsonb("raw_json"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    isDemo: boolean("is_demo").notNull().default(false),
  },
  (table) => [
    uniqueIndex("uq_vercel_deployment").on(table.deploymentId, table.isDemo),
    index("idx_vercel_date_demo").on(table.snapshotDate, table.isDemo),
  ],
);

export const webEvents = pgTable(
  "web_events",
  {
    id: serial("id").primaryKey(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    eventDate: date("event_date").notNull(),
    eventType: text("event_type").notNull(), // 'pageview' | 'web_vital' | 'cta_click' | 'whatsapp_click'
    path: text("path").notNull().default("/"),
    referrerHost: text("referrer_host"),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    deviceType: text("device_type"),
    lcpMs: integer("lcp_ms"),
    cls: numeric("cls", { precision: 6, scale: 4 }),
    inpMs: integer("inp_ms"),
    isDemo: boolean("is_demo").notNull().default(false),
  },
  (table) => [
    index("idx_web_events_occurred_at").on(table.occurredAt),
    index("idx_web_events_date_demo_type").on(table.eventDate, table.isDemo, table.eventType),
  ],
);

export const aqiDaily = pgTable(
  "aqi_daily",
  {
    id: serial("id").primaryKey(),
    metricDate: date("metric_date").notNull(),
    usAqiMedian: integer("us_aqi_median").notNull(),
    usAqiMax: integer("us_aqi_max"),
    pm25Median: numeric("pm25_median", { precision: 8, scale: 2 }),
    source: text("source").notNull(),
    rawJson: jsonb("raw_json"),
    isDemo: boolean("is_demo").notNull().default(false),
  },
  (table) => [uniqueIndex("uq_aqi_daily_date_demo").on(table.metricDate, table.isDemo)],
);

export const syncRuns = pgTable("sync_runs", {
  id: serial("id").primaryKey(),
  platform: text("platform").notNull(),
  triggerType: text("trigger_type").notNull().default("manual"), // 'manual' | 'cron' | 'import'
  status: text("status").notNull(), // 'ok' | 'error' | 'skipped'
  rowsUpserted: integer("rows_upserted").notNull().default(0),
  errorMessage: text("error_message"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

export const aiReports = pgTable("ai_reports", {
  id: serial("id").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  periodFrom: date("period_from").notNull(),
  periodTo: date("period_to").notNull(),
  reportType: text("report_type").notNull().default("manual_audit"),
  modelUsed: text("model_used").notNull(),
  interactionId: text("interaction_id"),
  title: text("title").notNull(),
  markdownBody: text("markdown_body").notNull(),
  highlightsJson: jsonb("highlights_json"),
  tokensUsed: integer("tokens_used"),
  sentToTelegram: boolean("sent_to_telegram").notNull().default(false),
  isDemo: boolean("is_demo").notNull().default(false),
});

export const aiChatMessages = pgTable("ai_chat_messages", {
  id: serial("id").primaryKey(),
  sessionId: text("session_id").notNull(),
  role: text("role").notNull(), // 'user' | 'assistant'
  content: text("content").notNull(),
  toolCallsJson: jsonb("tool_calls_json"),
  interactionId: text("interaction_id"),
  modelUsed: text("model_used"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const authAttempts = pgTable("auth_attempts", {
  ipKey: text("ip_key").primaryKey(),
  failedCount: integer("failed_count").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
