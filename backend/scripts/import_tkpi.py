"""Generate idempotent SQL seed (and optionally push via REST) for all 1,146 TKPI items."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import httpx

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import get_settings
from app.nutrition import load_tkpi_catalog

DEFAULT_SQL_OUT = BACKEND_DIR / "sql" / "003_seed_tkpi_1146.sql"


def _sql_str(val: object) -> str:
    return "'" + str(val or "").replace("'", "''") + "'"


def write_sql_migration(items: list[dict[str, object]], out_path: Path) -> None:
    lines = [
        "-- Seed 1,146 cleaned TKPI nutrition items sourced from intanypurbasari/food-nutrition.",
        "insert into public.nutrition_items (source_code, food_name, category, source, kcal_per_100g, protein_g, carbs_g, fat_g, fiber_g)",
        "select v.source_code, v.food_name, v.category, v.source, v.kcal_per_100g, v.protein_g, v.carbs_g, v.fat_g, v.fiber_g",
        "from (values",
    ]
    tuples = []
    for it in items:
        tuples.append(
            f"  ({_sql_str(it['source_code'])}, {_sql_str(it['food_name'])}, {_sql_str(it['category'])}, 'TKPI', "
            f"{it['kcal_per_100g']}, {it['protein_g']}, {it['carbs_g']}, {it['fat_g']}, {it['fiber_g']})"
        )
    lines.append(",\n".join(tuples))
    lines.extend(
        [
            ") as v(source_code, food_name, category, source, kcal_per_100g, protein_g, carbs_g, fat_g, fiber_g)",
            "where not exists (",
            "  select 1 from public.nutrition_items existing where existing.source_code = v.source_code",
            ");",
        ]
    )
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def push_to_supabase(items: list[dict[str, object]], batch_size: int = 200) -> int:
    cfg = get_settings()
    if not cfg.supabase_url or not cfg.supabase_service_role_key:
        raise RuntimeError("SUPABASE_SERVICE_ROLE_KEY diperlukan di .env untuk push langsung.")
    headers = {
        "apikey": cfg.supabase_service_role_key,
        "Authorization": f"Bearer {cfg.supabase_service_role_key}",
        "Content-Type": "application/json",
    }
    inserted = 0
    with httpx.Client(timeout=20.0) as client:
        for i in range(0, len(items), batch_size):
            batch = items[i : i + batch_size]
            resp = client.post(
                f"{cfg.supabase_rest_url}/nutrition_items",
                headers=headers,
                json=batch,
            )
            resp.raise_for_status()
            inserted += len(batch)
    return inserted


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate SQL and optionally push 1,146 TKPI rows.")
    parser.add_argument("--push", action="store_true", help="Push batches to Supabase REST using service role key.")
    args = parser.parse_args()

    items = load_tkpi_catalog()
    write_sql_migration(items, DEFAULT_SQL_OUT)
    print(f"Generated {len(items)} items into {DEFAULT_SQL_OUT}")
    if args.push:
        count = push_to_supabase(items)
        print(f"Pushed {count} items to Supabase")


if __name__ == "__main__":
    main()
