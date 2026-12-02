# AERA Bishkek — Пакет скриптов анализа данных (`analytics/`)

В этой папке собраны готовые скрипты для автоматической выгрузки и анализа всех метрик AERA Bishkek:
- `fetch_snapshot.mjs` — zero-dependency Node.js CLI для скачивания JSON/CSV-срезов через `/api/export`.
- `analyze_romi.py` — Python (`pandas`) скрипт для расчёта ROMI по каналам, юнит-экономики SKU и корреляции продаж со смогом AQI в Бишкеке.

---

## 1. Доступные SQL Views в Neon PostgreSQL (`DATABASE_URL`)

| View | Описание |
| :--- | :--- |
| `v_daily_funnel` | Сводка по дням: заказы (`COUNT(DISTINCT order_group_id)`), проданные шт., выручка, себестоимость, доставка, валовая прибыль, расход рекламы (USD и KGS), чистая прибыль, лиды, сессии GA4, визиты сайта, клики/показы GSC, AQI Бишкека, CAC, ROAS, ROMI%. |
| `v_channel_romi` | Эффективность по каналам (`meta_ads`, `instagram_organic`, `whatsapp`, `lalafo`, `google_seo`, `direct`, `blogger`): заказы, лиды, конверсия лида, выручка, расход, чистая прибыль, CAC, ROAS, ROMI%. |
| `v_unit_economics` | Продажи и маржинальность по каждому SKU (`AR-6614`, `AR-6662`, `AR-6662-PLUS`, `AR-669`, `AR-669-PLUS`, фильтры). |
| `v_meta_campaigns` | Кампании и объявления Meta Ads с расчётом CTR, CPC, CPL (сом) и флагом `stop_loss_flag`. |
| `v_seo_opportunities` | Поисковые запросы Google Search Console с позициями `4..20`, показами `>= 30` и `CTR < 5%`. |

Во всех views присутствует столбец `is_demo` (`false` — боевые данные, `true` — демо-данные).

---

## 2. REST Export API (`GET /api/export`)

Требует заголовок:
```http
Authorization: Bearer <ADMIN_API_KEY>
```

Параметры query string:
- `dataset`: `daily_funnel` | `channel_romi` | `unit_economics` | `meta_campaigns` | `seo_opportunities` | `sales` | `leads` | `meta_ads` | `ga4` | `gsc` | `vercel` | `aqi`
- `format`: `json` (по умолчанию) или `csv` (с UTF-8 BOM `\uFEFF` для Excel на Windows)
- `from`, `to`: даты `YYYY-MM-DD` (по умолчанию последние 30 дней по Бишкеку)
- `demo`: `false` (по умолчанию) или `true`

Пример `curl`:
```bash
curl -H "Authorization: Bearer $ADMIN_API_KEY" \
  "https://YOUR_ADMIN_URL/api/export?dataset=daily_funnel&format=csv&from=2026-11-01&to=2026-12-02" \
  -o funnel.csv
```

---

## 3. Быстрый запуск скриптов

### Node.js (без установки зависимостей)
```powershell
$env:ADMIN_BASE_URL="http://localhost:3001"
$env:ADMIN_API_KEY="aera_api_..."
node analytics/fetch_snapshot.mjs --from 2026-11-01 --to 2026-12-02 --format csv
```

### Python (`pandas`)
```powershell
python -m venv analytics/.venv
.\analytics\.venv\Scripts\Activate.ps1
pip install -r analytics/requirements.txt

# Автоматический режим: SQL если задан DATABASE_URL, иначе REST API
python analytics/analyze_romi.py --from 2026-11-01 --to 2026-12-02
```
