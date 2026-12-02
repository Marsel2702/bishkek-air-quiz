# AERA Bishkek Admin — Пошаговая настройка и деплой (`admin/SETUP.md`)

Админка и витрина живут в одном Git-репозитории, но деплоятся как **два независимых проекта на Vercel** с одной общей базой данных **Neon PostgreSQL**.

---

## 1. Раздельные таблицы Environment Variables (не перепутайте проекты!)

### Проект №1 на Vercel: **Витрина (`aera-kg.vercel.app`)**
- **Root Directory:** `.` (корень репозитория; `admin/` и `analytics/` исключены через `.vercelignore`).

| Переменная | Обязательна | Зачем нужна |
| :--- | :---: | :--- |
| `TELEGRAM_BOT_TOKEN` | Да | Отправка заявок с сайта в Telegram |
| `TELEGRAM_CHAT_ID` | Да | ID чата/группы для заявок |
| `DATABASE_URL` | Рекомендуется | Автозапись входящих лидов (`/api/order`) и телеметрии (`/api/collect`) в Neon |
| `WAQI_TOKEN` | Опционально | Токен AQICN для станций AQI Бишкека (иначе используется Sensor.Community) |

### Проект №2 на Vercel: **Приватная админ-панель (`aera-admin.vercel.app`)**
- **Root Directory:** `admin`

| Переменная | Обязательна | Зачем нужна |
| :--- | :---: | :--- |
| `DATABASE_URL` | Да | Та же строка подключения Neon PostgreSQL, что и у витрины |
| `ADMIN_PASSWORD_HASH` | Да | Хэш пароля владельца (`scrypt$...` из `setup-auth`) |
| `ADMIN_SESSION_SECRET` | Да | Секрет подписи HttpOnly-сессии |
| `ADMIN_API_KEY` | Да | Bearer-токен для скриптов (`analytics/`) и `/api/export` |
| `CRON_SECRET` | Да | Секрет для автоматических Vercel Cron (`/api/sync/cron`, `/api/ai/weekly-digest`) |
| `ADMIN_TOTP_SECRET` | Опционально | Секрет 2FA Google Authenticator (Base32) |
| `GEMINI_API_KEY` | Да (для AI) | Ключ Google AI Studio (`aistudio.google.com`) |
| `META_ACCESS_TOKEN` | Для Meta Ads | Бессрочный System User Token (см. раздел 4) |
| `META_AD_ACCOUNT_ID` | Для Meta Ads | ID рекламного кабинета (`act_123456789` или просто цифры) |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Для GA4/GSC | JSON сервисного аккаунта в одну строку (или base64) |
| `GA4_PROPERTY_ID` | Для GA4 | Числовой ID ресурса GA4 (напр. `412345678`) |
| `GSC_SITE_URL` | Для GSC | URL ресурса в Search Console (напр. `https://aera-kg.vercel.app/`) |
| `AERA_VERCEL_TOKEN` | Для Vercel | Токен Vercel API (без префикса `VERCEL_`, т.к. он зарезервирован платформой) |
| `AERA_VERCEL_PROJECT_ID` | Для Vercel | Project ID **проекта витрины** (начинается с `prj_...`) |
| `AERA_VERCEL_TEAM_ID` | Опционально | Team ID, если проекты в команде Vercel |
| `TELEGRAM_BOT_TOKEN` | Для дайджеста | Тот же бот (или отдельный) для AI-отчётов |
| `TELEGRAM_CHAT_ID` | Для дайджеста | Ваш личный Telegram Chat ID для еженедельных дайджестов |
| `WAQI_TOKEN` | Опционально | Для ежедневного синка AQI Бишкека |

---

## 2. Пошаговый первый запуск (от нуля до работающей панели)

### Шаг 1. Подключите Neon PostgreSQL (бесплатный тариф)
1. В Vercel Dashboard откройте проект витрины → вкладка **Storage / Marketplace → Add Integration → Neon** (или создайте базу на [neon.tech](https://neon.tech)).
2. Скопируйте строку подключения `DATABASE_URL` (вида `postgresql://user:pass@ep-...neon.tech/neondb?sslmode=require`).
3. Вставьте этот `DATABASE_URL` в:
   - `admin/.env.local` (локально);
   - настройки Environment Variables **проекта витрины** на Vercel;
   - настройки Environment Variables **проекта админки** на Vercel (на Шаге 5).

### Шаг 2. Сгенерируйте пароль владельца, 2FA и API-ключи
Из корня репозитория выполните:
```powershell
npm run admin:setup-auth
```
Скрипт попросит придумать пароль (минимум 8 символов) и предложит включить 2FA (Google Authenticator). Скопируйте выведенные строки (`ADMIN_PASSWORD_HASH`, `ADMIN_SESSION_SECRET`, `ADMIN_API_KEY`, `CRON_SECRET`, опционально `ADMIN_TOTP_SECRET`) в `admin/.env.local` (шаблон — в `admin/.env.example`).
- Если включили 2FA — добавьте выданный `otpauth://...` ключ в Google Authenticator / 1Password.

### Шаг 3. Создайте таблицы, SQL Views и справочник SKU
```powershell
npm run admin:db:init
```
Команда применит схему Drizzle (`14` таблиц), создаст `5` аналитических SQL Views (`v_daily_funnel`, `v_channel_romi`, `v_unit_economics`, `v_meta_campaigns`, `v_seo_opportunities`) и загрузит актуальные цены моделей из `siteConfig.js`.

### Шаг 4. Проверьте локально
```powershell
npm run admin:dev
```
Откройте `http://localhost:3001`, войдите по своему паролю, перейдите в **Подключения → Загрузить демо (30д)** и переключите тумблер в шапке на **Демо**, чтобы проверить все графики, продажи и AI-чат. Перед переходом к реальной работе нажмите **Очистить демо**.

### Шаг 5. Задеплойте админку как отдельный проект на Vercel
1. В Vercel нажмите **Add New → Project** и выберите тот же GitHub-репозиторий `bishkek-air-quiz`.
2. В настройках проекта укажите **Root Directory: `admin`** (Framework Preset автоматически определится как `Next.js`).
3. Добавьте все переменные из Таблицы 2 в **Environment Variables**.
4. Нажмите **Deploy**. Крон-задачи из `admin/vercel.json` (`/api/sync/cron` ежедневно в 00:00 UTC = 06:00 Бишкек и `/api/ai/weekly-digest` по воскресеньям в 14:00 UTC = 20:00 Бишкек) активируются автоматически.
5. **Дополнительная защита (по желанию):** в Vercel Settings → Deployment Protection для проекта админки можно включить *Vercel Authentication*, чтобы посторонние даже не видели страницу `/login`.

---

## 3. Получение ключа Google AI Studio (`GEMINI_API_KEY`)

1. Откройте [Google AI Studio](https://aistudio.google.com/apikey).
2. Нажмите **Create API key** и выберите или создайте проект Google Cloud.
3. Скопируйте ключ и сохраните в `GEMINI_API_KEY`.
4. В разделе **Подключения** в админке нажмите **Тест** на карточке *Google AI Studio* — должен загореться зелёный статус.

---

## 4. Meta Ads: бессрочный System User Token (чтобы не истекал каждые 60 дней)

Обычный пользовательский токен из Graph API Explorer сгорает через 60 дней. Для продакшн-админки создайте **бессрочного системного пользователя**:

1. Откройте [Meta Business Settings](https://business.facebook.com/settings/) и выберите ваш Business Portfolio.
2. В левом меню перейдите в **Users → System Users → Add**.
3. Имя: например `AERA Analytics Reader`, роль: **Admin** (или Employee).
4. Выберите созданного System User → **Assign Assets → Ad Accounts** → отметьте ваш рекламный кабинет AERA и выдайте право **View performance** (или Full control).
5. Нажмите **Generate New Token**:
   - Выберите ваше Meta-приложение;
   - В разделе **Token expiration** выберите **Never** (бессрочный);
   - Отметьте разрешение **`ads_read`** (и при желании `read_insights`).
6. Скопируйте токен → `META_ACCESS_TOKEN`.
7. ID кабинета (число из Ads Manager URL `act=123456789...`) → `META_AD_ACCOUNT_ID`.

---

## 5. Один Google Service Account сразу для GA4 и Google Search Console

1. Откройте [Google Cloud Console](https://console.cloud.google.com/) → создайте или выберите проект.
2. В **APIs & Services → Library** включите два API:
   - **Google Analytics Data API**
   - **Google Search Console API**
3. Перейдите в **IAM & Admin → Service Accounts → Create Service Account** (имя `aera-analytics-reader`).
4. Откройте созданный аккаунт → вкладка **Keys → Add Key → Create new key → JSON**. Скачается файл `.json`.
5. Скопируйте `client_email` из этого файла (вида `aera-analytics-reader@....iam.gserviceaccount.com`):
   - **В Google Analytics 4:** Admin → Property → **Property Access Management → Add users** → вставьте `client_email`, роль **Viewer**. В `GA4_PROPERTY_ID` укажите числовой **Property ID** из *Property Details*.
   - **В Google Search Console:** выберите ресурс `https://aera-kg.vercel.app/` (или доменный ресурс `sc-domain:aera.kg`) → **Settings → Users and permissions → Add user** → вставьте `client_email`, права **Full** (или Restricted). В `GSC_SITE_URL` укажите точный адрес ресурса из Search Console.
6. Весь скачанный JSON-файл сожмите в одну строку (убедитесь, что внутри `private_key` остались `\\n`) и вставьте в `GOOGLE_SERVICE_ACCOUNT_JSON`.

---

## 6. Vercel API Token (деплои витрины)

1. Откройте Vercel → **Account Settings → Tokens → Create** (Scope: ваш аккаунт/команда, Expiration: No Expiration или 1 год) → `AERA_VERCEL_TOKEN`.
2. Откройте проект **витрины** (`aera-kg`) → **Settings → General → Project ID** (`prj_...`) → `AERA_VERCEL_PROJECT_ID`.

---

## 7. Анализ внешними скриптами (`analytics/`)

После деплоя задайте локально `ADMIN_BASE_URL=https://ВАША_АДМИНКА.vercel.app` и `ADMIN_API_KEY=...` (и при желании `DATABASE_URL`):
- Выгрузка CSV/JSON: `node analytics/fetch_snapshot.mjs --format csv`
- Python ROMI + корреляция AQI: `python analytics/analyze_romi.py`
