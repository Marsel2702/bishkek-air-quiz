-- Аналитические SQL Views для AERA Bishkek Admin и внешних скриптов (analytics/)
-- Все соединения агрегируются по (date/channel/sku, is_demo) в отдельных CTE для защиты от дублирования строк.

CREATE OR REPLACE VIEW v_daily_funnel AS
WITH
  sales_agg AS (
    SELECT
      sale_date AS metric_date,
      is_demo,
      COUNT(DISTINCT order_group_id) FILTER (WHERE status = 'completed')::int AS orders,
      COALESCE(SUM(quantity) FILTER (WHERE status = 'completed'), 0)::int AS units_sold,
      COALESCE(SUM(total_revenue_kgs) FILTER (WHERE status = 'completed'), 0)::numeric(12,2) AS revenue_kgs,
      COALESCE(SUM(unit_cogs_kgs * quantity) FILTER (WHERE status = 'completed'), 0)::numeric(12,2) AS cogs_kgs,
      COALESCE(SUM(delivery_cost_kgs + other_cost_kgs) FILTER (WHERE status = 'completed'), 0)::numeric(12,2) AS fulfillment_kgs,
      COALESCE(SUM(net_profit_kgs) FILTER (WHERE status = 'completed'), 0)::numeric(12,2) AS gross_profit_kgs
    FROM sales
    GROUP BY sale_date, is_demo
  ),
  leads_agg AS (
    SELECT
      lead_date AS metric_date,
      is_demo,
      COUNT(*)::int AS leads_total,
      COUNT(*) FILTER (WHERE status = 'won')::int AS leads_won
    FROM leads
    GROUP BY lead_date, is_demo
  ),
  ads_agg AS (
    SELECT
      metric_date,
      is_demo,
      COALESCE(SUM(spend_usd), 0)::numeric(12,4) AS ad_spend_usd,
      COALESCE(SUM(spend_kgs), 0)::numeric(12,2) AS ad_spend_kgs,
      COALESCE(SUM(impressions), 0)::int AS ad_impressions,
      COALESCE(SUM(clicks), 0)::int AS ad_clicks,
      COALESCE(SUM(leads_count + messaging_started), 0)::int AS ad_leads
    FROM ad_metrics_daily
    GROUP BY metric_date, is_demo
  ),
  ga4_agg AS (
    SELECT
      metric_date,
      is_demo,
      COALESCE(SUM(sessions), 0)::int AS ga4_sessions,
      COALESCE(SUM(users), 0)::int AS ga4_users,
      COALESCE(SUM(view_item), 0)::int AS ga4_view_item,
      COALESCE(SUM(add_to_cart), 0)::int AS ga4_add_to_cart,
      COALESCE(SUM(generate_lead), 0)::int AS ga4_leads,
      COALESCE(SUM(whatsapp_click), 0)::int AS ga4_whatsapp_clicks
    FROM ga4_daily
    GROUP BY metric_date, is_demo
  ),
  web_agg AS (
    SELECT
      event_date AS metric_date,
      is_demo,
      COUNT(*) FILTER (WHERE event_type = 'pageview')::int AS web_pageviews,
      COUNT(*) FILTER (WHERE event_type = 'whatsapp_click')::int AS web_wa_clicks,
      ROUND(AVG(lcp_ms) FILTER (WHERE lcp_ms IS NOT NULL))::int AS avg_lcp_ms
    FROM web_events
    GROUP BY event_date, is_demo
  ),
  gsc_agg AS (
    SELECT
      metric_date,
      is_demo,
      COALESCE(SUM(clicks), 0)::int AS gsc_clicks,
      COALESCE(SUM(impressions), 0)::int AS gsc_impressions
    FROM gsc_daily
    GROUP BY metric_date, is_demo
  ),
  aqi_agg AS (
    SELECT
      metric_date,
      is_demo,
      MAX(us_aqi_median)::int AS aqi_median,
      MAX(pm25_median)::numeric(8,2) AS pm25_median
    FROM aqi_daily
    GROUP BY metric_date, is_demo
  ),
  all_dates AS (
    SELECT metric_date, is_demo FROM sales_agg
    UNION
    SELECT metric_date, is_demo FROM leads_agg
    UNION
    SELECT metric_date, is_demo FROM ads_agg
    UNION
    SELECT metric_date, is_demo FROM ga4_agg
    UNION
    SELECT metric_date, is_demo FROM web_agg
    UNION
    SELECT metric_date, is_demo FROM gsc_agg
    UNION
    SELECT metric_date, is_demo FROM aqi_agg
  )
SELECT
  d.metric_date::text AS date,
  d.is_demo,
  COALESCE(s.orders, 0) AS orders,
  COALESCE(s.units_sold, 0) AS units_sold,
  COALESCE(s.revenue_kgs, 0)::numeric(12,2) AS revenue_kgs,
  COALESCE(s.cogs_kgs, 0)::numeric(12,2) AS cogs_kgs,
  COALESCE(s.fulfillment_kgs, 0)::numeric(12,2) AS fulfillment_kgs,
  COALESCE(s.gross_profit_kgs, 0)::numeric(12,2) AS gross_profit_kgs,
  COALESCE(a.ad_spend_usd, 0)::numeric(12,4) AS ad_spend_usd,
  COALESCE(a.ad_spend_kgs, 0)::numeric(12,2) AS ad_spend_kgs,
  (COALESCE(s.gross_profit_kgs, 0) - COALESCE(a.ad_spend_kgs, 0))::numeric(12,2) AS net_profit_kgs,
  COALESCE(l.leads_total, 0) AS leads_total,
  COALESCE(l.leads_won, 0) AS leads_won,
  COALESCE(a.ad_impressions, 0) AS ad_impressions,
  COALESCE(a.ad_clicks, 0) AS ad_clicks,
  COALESCE(a.ad_leads, 0) AS ad_leads,
  COALESCE(g4.ga4_sessions, 0) AS ga4_sessions,
  COALESCE(g4.ga4_users, 0) AS ga4_users,
  COALESCE(g4.ga4_view_item, 0) AS ga4_view_item,
  COALESCE(g4.ga4_add_to_cart, 0) AS ga4_add_to_cart,
  COALESCE(g4.ga4_leads, 0) AS ga4_leads,
  COALESCE(g4.ga4_whatsapp_clicks, 0) AS ga4_whatsapp_clicks,
  COALESCE(w.web_pageviews, 0) AS web_pageviews,
  COALESCE(w.web_wa_clicks, 0) AS web_wa_clicks,
  w.avg_lcp_ms,
  COALESCE(gsc.gsc_clicks, 0) AS gsc_clicks,
  COALESCE(gsc.gsc_impressions, 0) AS gsc_impressions,
  aq.aqi_median,
  aq.pm25_median,
  CASE
    WHEN COALESCE(s.orders, 0) > 0 THEN ROUND(COALESCE(a.ad_spend_kgs, 0) / s.orders, 2)
    ELSE NULL
  END AS cac_kgs,
  CASE
    WHEN COALESCE(a.ad_spend_kgs, 0) > 0 THEN ROUND(COALESCE(s.revenue_kgs, 0) / a.ad_spend_kgs, 2)
    ELSE NULL
  END AS roas,
  CASE
    WHEN COALESCE(a.ad_spend_kgs, 0) > 0 THEN ROUND(((COALESCE(s.gross_profit_kgs, 0) - a.ad_spend_kgs) / a.ad_spend_kgs) * 100, 1)
    ELSE NULL
  END AS romi_pct
FROM all_dates d
LEFT JOIN sales_agg s ON s.metric_date = d.metric_date AND s.is_demo = d.is_demo
LEFT JOIN leads_agg l ON l.metric_date = d.metric_date AND l.is_demo = d.is_demo
LEFT JOIN ads_agg a ON a.metric_date = d.metric_date AND a.is_demo = d.is_demo
LEFT JOIN ga4_agg g4 ON g4.metric_date = d.metric_date AND g4.is_demo = d.is_demo
LEFT JOIN web_agg w ON w.metric_date = d.metric_date AND w.is_demo = d.is_demo
LEFT JOIN gsc_agg gsc ON gsc.metric_date = d.metric_date AND gsc.is_demo = d.is_demo
LEFT JOIN aqi_agg aq ON aq.metric_date = d.metric_date AND aq.is_demo = d.is_demo;

CREATE OR REPLACE VIEW v_channel_romi AS
WITH
  sales_ch AS (
    SELECT
      channel,
      is_demo,
      COUNT(DISTINCT order_group_id) FILTER (WHERE status = 'completed')::int AS orders,
      COALESCE(SUM(quantity) FILTER (WHERE status = 'completed'), 0)::int AS units_sold,
      COALESCE(SUM(total_revenue_kgs) FILTER (WHERE status = 'completed'), 0)::numeric(12,2) AS revenue_kgs,
      COALESCE(SUM(net_profit_kgs) FILTER (WHERE status = 'completed'), 0)::numeric(12,2) AS gross_profit_kgs
    FROM sales
    GROUP BY channel, is_demo
  ),
  leads_ch AS (
    SELECT
      source_channel AS channel,
      is_demo,
      COUNT(*)::int AS leads
    FROM leads
    GROUP BY source_channel, is_demo
  ),
  ads_ch AS (
    SELECT
      platform AS channel,
      is_demo,
      COALESCE(SUM(spend_usd), 0)::numeric(12,4) AS ad_spend_usd,
      COALESCE(SUM(spend_kgs), 0)::numeric(12,2) AS ad_spend_kgs
    FROM ad_metrics_daily
    GROUP BY platform, is_demo
  ),
  all_channels AS (
    SELECT channel, is_demo FROM sales_ch
    UNION
    SELECT channel, is_demo FROM leads_ch
    UNION
    SELECT channel, is_demo FROM ads_ch
  )
SELECT
  c.channel,
  c.is_demo,
  COALESCE(s.orders, 0) AS orders,
  COALESCE(s.units_sold, 0) AS units_sold,
  COALESCE(l.leads, 0) AS leads,
  COALESCE(s.revenue_kgs, 0)::numeric(12,2) AS revenue_kgs,
  COALESCE(s.gross_profit_kgs, 0)::numeric(12,2) AS gross_profit_kgs,
  COALESCE(a.ad_spend_usd, 0)::numeric(12,4) AS ad_spend_usd,
  COALESCE(a.ad_spend_kgs, 0)::numeric(12,2) AS ad_spend_kgs,
  (COALESCE(s.gross_profit_kgs, 0) - COALESCE(a.ad_spend_kgs, 0))::numeric(12,2) AS net_profit_kgs,
  CASE
    WHEN COALESCE(l.leads, 0) > 0 THEN ROUND((COALESCE(s.orders, 0)::numeric / l.leads) * 100, 1)
    ELSE NULL
  END AS cr_lead_to_sale_pct,
  CASE
    WHEN COALESCE(s.orders, 0) > 0 THEN ROUND(COALESCE(a.ad_spend_kgs, 0) / s.orders, 2)
    ELSE NULL
  END AS cac_kgs,
  CASE
    WHEN COALESCE(a.ad_spend_kgs, 0) > 0 THEN ROUND(COALESCE(s.revenue_kgs, 0) / a.ad_spend_kgs, 2)
    ELSE NULL
  END AS roas,
  CASE
    WHEN COALESCE(a.ad_spend_kgs, 0) > 0 THEN ROUND(((COALESCE(s.gross_profit_kgs, 0) - a.ad_spend_kgs) / a.ad_spend_kgs) * 100, 1)
    ELSE NULL
  END AS romi_pct
FROM all_channels c
LEFT JOIN sales_ch s ON s.channel = c.channel AND s.is_demo = c.is_demo
LEFT JOIN leads_ch l ON l.channel = c.channel AND l.is_demo = c.is_demo
LEFT JOIN ads_ch a ON a.channel = c.channel AND a.is_demo = c.is_demo;

CREATE OR REPLACE VIEW v_unit_economics AS
SELECT
  s.sku,
  COALESCE(MAX(k.name), MAX(s.product_name)) AS product_name,
  s.is_demo,
  COUNT(DISTINCT s.order_group_id) FILTER (WHERE s.status = 'completed')::int AS orders,
  COALESCE(SUM(s.quantity) FILTER (WHERE s.status = 'completed'), 0)::int AS units_sold,
  COALESCE(SUM(s.total_revenue_kgs) FILTER (WHERE s.status = 'completed'), 0)::numeric(12,2) AS revenue_kgs,
  CASE
    WHEN COALESCE(SUM(s.quantity) FILTER (WHERE s.status = 'completed'), 0) > 0
      THEN ROUND(SUM(s.total_revenue_kgs) FILTER (WHERE s.status = 'completed') / SUM(s.quantity) FILTER (WHERE s.status = 'completed'), 2)
    ELSE 0
  END AS avg_price_kgs,
  COALESCE(SUM(s.unit_cogs_kgs * s.quantity) FILTER (WHERE s.status = 'completed'), 0)::numeric(12,2) AS total_cogs_kgs,
  COALESCE(SUM(s.delivery_cost_kgs + s.other_cost_kgs) FILTER (WHERE s.status = 'completed'), 0)::numeric(12,2) AS total_delivery_kgs,
  COALESCE(SUM(s.net_profit_kgs) FILTER (WHERE s.status = 'completed'), 0)::numeric(12,2) AS gross_profit_kgs,
  CASE
    WHEN COALESCE(SUM(s.total_revenue_kgs) FILTER (WHERE s.status = 'completed'), 0) > 0
      THEN ROUND((SUM(s.net_profit_kgs) FILTER (WHERE s.status = 'completed') / SUM(s.total_revenue_kgs) FILTER (WHERE s.status = 'completed')) * 100, 1)
    ELSE 0
  END AS margin_pct
FROM sales s
LEFT JOIN sku_catalog k ON k.sku = s.sku
GROUP BY s.sku, s.is_demo;

CREATE OR REPLACE VIEW v_meta_campaigns AS
SELECT
  campaign_id,
  campaign_name,
  ad_name,
  is_demo,
  COALESCE(SUM(spend_usd), 0)::numeric(12,4) AS spend_usd,
  COALESCE(SUM(spend_kgs), 0)::numeric(12,2) AS spend_kgs,
  COALESCE(SUM(impressions), 0)::int AS impressions,
  COALESCE(SUM(reach), 0)::int AS reach,
  COALESCE(SUM(clicks), 0)::int AS clicks,
  CASE
    WHEN COALESCE(SUM(impressions), 0) > 0 THEN ROUND((SUM(clicks)::numeric / SUM(impressions)) * 100, 2)
    ELSE 0
  END AS ctr_pct,
  CASE
    WHEN COALESCE(SUM(clicks), 0) > 0 THEN ROUND(SUM(spend_usd) / SUM(clicks), 4)
    ELSE 0
  END AS cpc_usd,
  COALESCE(SUM(leads_count), 0)::int AS leads_count,
  COALESCE(SUM(messaging_started), 0)::int AS messaging_started,
  COALESCE(SUM(leads_count + messaging_started), 0)::int AS total_leads,
  CASE
    WHEN COALESCE(SUM(leads_count + messaging_started), 0) > 0
      THEN ROUND(SUM(spend_kgs) / SUM(leads_count + messaging_started), 2)
    ELSE NULL
  END AS cpl_kgs,
  CASE
    WHEN COALESCE(SUM(leads_count + messaging_started), 0) > 0
      AND (SUM(spend_kgs) / SUM(leads_count + messaging_started)) > 160
      THEN TRUE
    WHEN COALESCE(SUM(leads_count + messaging_started), 0) = 0 AND COALESCE(SUM(spend_kgs), 0) >= 500
      THEN TRUE
    ELSE FALSE
  END AS stop_loss_flag
FROM ad_metrics_daily
WHERE platform = 'meta_ads'
GROUP BY campaign_id, campaign_name, ad_name, is_demo;

CREATE OR REPLACE VIEW v_seo_opportunities AS
SELECT
  query,
  page,
  is_demo,
  SUM(clicks)::int AS clicks,
  SUM(impressions)::int AS impressions,
  CASE
    WHEN SUM(impressions) > 0 THEN ROUND((SUM(clicks)::numeric / SUM(impressions)) * 100, 2)
    ELSE 0
  END AS ctr_pct,
  ROUND(AVG(position), 1) AS avg_position
FROM gsc_daily
GROUP BY query, page, is_demo
HAVING SUM(impressions) >= 30
  AND AVG(position) BETWEEN 4 AND 20
  AND (CASE WHEN SUM(impressions) > 0 THEN SUM(clicks)::numeric / SUM(impressions) ELSE 0 END) < 0.05
ORDER BY SUM(impressions) DESC;
