#!/usr/bin/env python3
"""
AERA Bishkek — Анализ ROMI, юнит-экономики SKU и корреляции продаж со смогом AQI Бишкека.
Поддерживает два режима получения данных:
  1) --mode sql : напрямую из Neon PostgreSQL (DATABASE_URL, SQL Views v_daily_funnel / v_channel_romi / v_unit_economics)
  2) --mode api : через REST API админки (/api/export с Authorization: Bearer ADMIN_API_KEY)
  3) --mode auto (по умолчанию): SQL если задан DATABASE_URL, иначе REST API
"""

from __future__ import annotations

import argparse
import math
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any


def bishkek_date(days_ago: int = 0) -> str:
    tz = timezone(timedelta(hours=6))
    dt = datetime.now(tz) - timedelta(days=days_ago)
    return dt.strftime("%Y-%m-%d")


def load_env_files() -> None:
    try:
        from dotenv import load_dotenv
    except ImportError:
        return
    root = Path(__file__).resolve().parent.parent
    for candidate in (root / "admin" / ".env.local", root / ".env"):
        if candidate.exists():
            load_dotenv(candidate, override=False)


def compute_pearson_correlation(xs: list[float], ys: list[float]) -> tuple[float | None, str]:
    pairs = [(float(x), float(y)) for x, y in zip(xs, ys) if x is not None and y is not None and not math.isnan(x) and not math.isnan(y)]
    if len(pairs) < 5:
        return None, f"Недостаточно дней с замерами AQI для корреляции (нужно >= 5, доступно: {len(pairs)})."

    ax = [p[0] for p in pairs]
    ay = [p[1] for p in pairs]
    mean_x = sum(ax) / len(ax)
    mean_y = sum(ay) / len(ay)

    var_x = sum((x - mean_x) ** 2 for x in ax)
    var_y = sum((y - mean_y) ** 2 for y in ay)

    if var_x <= 1e-12 or var_y <= 1e-12:
        return None, "Нулевая дисперсия (все значения AQI или заказов одинаковы) — корреляция не определена."

    cov = sum((x - mean_x) * (y - mean_y) for x, y in pairs)
    r = cov / math.sqrt(var_x * var_y)
    return round(r, 3), f"Корреляция Пирсона r={r:.3f} (n={len(pairs)} дней)"


def fetch_via_sql(database_url: str, date_from: str, date_to: str, is_demo: bool) -> dict[str, Any]:
    import pandas as pd
    import psycopg

    with psycopg.connect(database_url) as conn:
        df_daily = pd.read_sql_query(
            """
            SELECT date, orders, units_sold, revenue_kgs, ad_spend_kgs, net_profit_kgs, leads_total, aqi_median, cac_kgs, romi_pct
            FROM v_daily_funnel
            WHERE is_demo = %s AND date >= %s AND date <= %s
            ORDER BY date ASC
            """,
            conn,
            params=(is_demo, date_from, date_to),
        )
        df_channels = pd.read_sql_query(
            """
            SELECT channel, orders, leads, revenue_kgs, ad_spend_kgs, net_profit_kgs, cac_kgs, roas, romi_pct
            FROM v_channel_romi
            WHERE is_demo = %s
            ORDER BY revenue_kgs DESC
            """,
            conn,
            params=(is_demo,),
        )
        df_sku = pd.read_sql_query(
            """
            SELECT sku, product_name, orders, units_sold, revenue_kgs, avg_price_kgs, gross_profit_kgs, margin_pct
            FROM v_unit_economics
            WHERE is_demo = %s
            ORDER BY revenue_kgs DESC
            """,
            conn,
            params=(is_demo,),
        )
    return {"daily": df_daily, "channels": df_channels, "skus": df_sku}


def fetch_via_api(base_url: str, api_key: str, date_from: str, date_to: str, is_demo: bool) -> dict[str, Any]:
    import pandas as pd
    import requests

    headers = {"Authorization": f"Bearer {api_key}"}
    demo_str = "true" if is_demo else "false"
    out: dict[str, Any] = {}

    for key, dataset in (("daily", "daily_funnel"), ("channels", "channel_romi"), ("skus", "unit_economics")):
        resp = requests.get(
            f"{base_url.rstrip('/')}/api/export",
            params={"dataset": dataset, "format": "json", "from": date_from, "to": date_to, "demo": demo_str},
            headers=headers,
            timeout=20,
        )
        resp.raise_for_status()
        payload = resp.json()
        out[key] = pd.DataFrame(payload.get("rows", []))

    return out


def main() -> int:
    parser = argparse.ArgumentParser(description="Анализ ROMI, SKU и корреляции AQI для AERA Bishkek")
    parser.add_argument("--mode", choices=["auto", "sql", "api"], default="auto", help="Источник данных")
    parser.add_argument("--from", dest="date_from", default=bishkek_date(29), help="Дата начала YYYY-MM-DD")
    parser.add_argument("--to", dest="date_to", default=bishkek_date(0), help="Дата конца YYYY-MM-DD")
    parser.add_argument("--demo", action="store_true", help="Анализировать демо-данные (по умолчанию False)")
    parser.add_argument("--url", default="", help="URL админки (для --mode api)")
    args = parser.parse_args()

    load_env_files()
    db_url = os.environ.get("DATABASE_URL", "").strip()
    api_key = os.environ.get("ADMIN_API_KEY", "").strip()
    base_url = (args.url or os.environ.get("ADMIN_BASE_URL") or "http://localhost:3001").strip()

    mode = args.mode
    if mode == "auto":
        mode = "sql" if db_url else "api"

    if mode == "sql":
        if not db_url:
            print("Ошибка: для --mode sql требуется переменная DATABASE_URL.", file=sys.stderr)
            return 1
        data = fetch_via_sql(db_url, args.date_from, args.date_to, args.demo)
    else:
        if not api_key:
            print("Ошибка: для --mode api требуется переменная ADMIN_API_KEY.", file=sys.stderr)
            return 1
        data = fetch_via_api(base_url, api_key, args.date_from, args.date_to, args.demo)

    df_daily = data["daily"]
    df_channels = data["channels"]
    df_sku = data["skus"]

    print(f"\n=== AERA Bishkek Analytics ({mode.upper()}) | {args.date_from} .. {args.date_to} | demo={args.demo} ===\n")

    if not df_channels.empty:
        print("--- Эффективность каналов (ROMI / CAC) ---")
        print(df_channels.to_string(index=False))
        print()
    else:
        print("--- Каналы: нет данных ---\n")

    if not df_sku.empty:
        print("--- Юнит-экономика по SKU ---")
        print(df_sku.to_string(index=False))
        print()
    else:
        print("--- SKU: нет данных ---\n")

    if not df_daily.empty and "aqi_median" in df_daily.columns and "orders" in df_daily.columns:
        valid = df_daily.dropna(subset=["aqi_median", "orders"])
        aqi_vals = [float(v) for v in valid["aqi_median"].tolist()]
        order_vals = [float(v) for v in valid["orders"].tolist()]
        r_val, msg = compute_pearson_correlation(aqi_vals, order_vals)
        print("--- Корреляция смога Бишкека (AQI) и заказов ---")
        print(msg)
        if r_val is not None:
            if r_val >= 0.4:
                print("Вывод: заметная прямая связь — при росте AQI стоит усиливать бюджет в Meta Ads / Lalafo.")
            elif r_val <= -0.4:
                print("Вывод: обратная связь — проверьте смещение по дням недели или задержку доставки.")
            else:
                print("Вывод: слабая линейная связь на текущем отрезке.")
    else:
        print("--- Корреляция AQI: нет данных AQI/заказов за выбранный период ---")

    print()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
