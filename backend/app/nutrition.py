"""Deterministic nutrition calculations and local TKPI fallback catalog."""

from __future__ import annotations

import csv
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Literal

TKPI_CSV_PATH = Path(__file__).resolve().parents[1] / "data" / "tkpi_clean.csv"

Gender = Literal["male", "female"]
DietGoal = Literal["deficit", "maintain", "maintenance", "surplus"]

GOAL_DELTA: dict[str, int] = {
    "deficit": -500,
    "maintain": 0,
    "maintenance": 0,
    "surplus": 300,
}

FALLBACK_TKPI_CATALOG: list[dict[str, object]] = [
    {
        "source_code": "TKPI-001",
        "food_name": "Nasi Putih Kukus",
        "category": "Makanan Pokok",
        "source": "TKPI",
        "kcal_per_100g": 130.0,
        "protein_g": 2.7,
        "carbs_g": 28.0,
        "fat_g": 0.3,
        "fiber_g": 0.4,
    },
    {
        "source_code": "TKPI-002",
        "food_name": "Nasi Merah Kukus",
        "category": "Makanan Pokok",
        "source": "TKPI",
        "kcal_per_100g": 110.0,
        "protein_g": 2.6,
        "carbs_g": 23.0,
        "fat_g": 0.9,
        "fiber_g": 1.8,
    },
    {
        "source_code": "TKPI-003",
        "food_name": "Dada Ayam Panggang",
        "category": "Lauk Hewani",
        "source": "TKPI",
        "kcal_per_100g": 165.0,
        "protein_g": 31.0,
        "carbs_g": 0.0,
        "fat_g": 3.6,
        "fiber_g": 0.0,
    },
    {
        "source_code": "TKPI-004",
        "food_name": "Telur Ayam Rebus",
        "category": "Lauk Hewani",
        "source": "TKPI",
        "kcal_per_100g": 155.0,
        "protein_g": 12.6,
        "carbs_g": 1.1,
        "fat_g": 10.6,
        "fiber_g": 0.0,
    },
    {
        "source_code": "TKPI-005",
        "food_name": "Tempe Kukus",
        "category": "Lauk Nabati",
        "source": "TKPI",
        "kcal_per_100g": 193.0,
        "protein_g": 19.0,
        "carbs_g": 9.4,
        "fat_g": 8.8,
        "fiber_g": 3.2,
    },
    {
        "source_code": "TKPI-007",
        "food_name": "Ikan Kembung Bakar",
        "category": "Lauk Hewani",
        "source": "TKPI",
        "kcal_per_100g": 167.0,
        "protein_g": 21.4,
        "carbs_g": 0.0,
        "fat_g": 8.5,
        "fiber_g": 0.0,
    },
    {
        "source_code": "TKPI-009",
        "food_name": "Tumis Kangkung Polos",
        "category": "Sayuran",
        "source": "TKPI",
        "kcal_per_100g": 48.0,
        "protein_g": 2.8,
        "carbs_g": 4.2,
        "fat_g": 2.4,
        "fiber_g": 2.5,
    },
    {
        "source_code": "TKPI-013",
        "food_name": "Ubi Jalar Rebus",
        "category": "Makanan Pokok",
        "source": "TKPI",
        "kcal_per_100g": 86.0,
        "protein_g": 1.6,
        "carbs_g": 20.1,
        "fat_g": 0.1,
        "fiber_g": 3.0,
    },
]


def normalize_goal_for_db(goal: str) -> str:
    """Normalize goal variant to Supabase enum (`deficit`, `maintenance`, `surplus`)."""
    g = goal.strip().lower()
    if g in {"maintain", "maintenance"}:
        return "maintenance"
    if g in {"deficit", "surplus"}:
        return g
    return "maintenance"


@dataclass(frozen=True)
class NutritionTargetsResult:
    bmr: int
    tdee: int
    target_calories: int
    protein_g: int
    carbs_g: int
    fat_g: int
    fiber_g: int
    water_ml: int
    calorie_delta: int


def calculate_nutrition_targets(
    *,
    gender: str,
    age: int,
    weight_kg: float,
    height_cm: float,
    activity_factor: float = 1.55,
    goal: str = "maintenance",
) -> NutritionTargetsResult:
    """Compute BMR (Mifflin-St Jeor), TDEE, and daily macro allocations deterministically."""
    safe_weight = max(25.0, min(300.0, float(weight_kg)))
    safe_height = max(90.0, min(250.0, float(height_cm)))
    safe_age = max(10, min(110, int(age)))
    safe_activity = max(1.1, min(2.2, float(activity_factor)))

    base = 10.0 * safe_weight + 6.25 * safe_height - 5.0 * safe_age
    is_male = gender.strip().lower() == "male"
    bmr = round(base + 5.0 if is_male else base - 161.0)
    tdee = round(bmr * safe_activity)

    delta = GOAL_DELTA.get(goal.strip().lower(), 0)
    min_floor = 1500 if is_male else 1200
    target_calories = max(min_floor, tdee + delta)
    calorie_delta = target_calories - tdee

    protein_g = round(safe_weight * (1.85 if goal.strip().lower() == "deficit" else 1.7))
    fat_g = round((target_calories * 0.27) / 9.0)
    carbs_g = max(50, round((target_calories - protein_g * 4.0 - fat_g * 9.0) / 4.0))
    fiber_g = round((target_calories / 1000.0) * 14.0)
    water_ml = round(safe_weight * 35.0)

    return NutritionTargetsResult(
        bmr=bmr,
        tdee=tdee,
        target_calories=target_calories,
        protein_g=protein_g,
        carbs_g=carbs_g,
        fat_g=fat_g,
        fiber_g=fiber_g,
        water_ml=water_ml,
        calorie_delta=calorie_delta,
    )


def generate_diet_recommendation(
    *,
    gender: str,
    age: int,
    weight_kg: float,
    height_cm: float,
    activity_factor: float = 1.55,
) -> dict[str, object]:
    """Classify BMI with WHO Asia-Pacific cutoffs and recommend goal + targets."""
    height_m = max(1.2, float(height_cm) / 100.0)
    bmi = round(float(weight_kg) / (height_m * height_m), 1)
    ideal_min = round(18.5 * height_m * height_m)
    ideal_max = round(22.9 * height_m * height_m)

    if bmi < 18.5:
        category = "Berat Badan Kurang"
        recommended_goal = "surplus"
    elif bmi >= 25.0:
        category = "Obesitas"
        recommended_goal = "deficit"
    elif bmi >= 23.0:
        category = "Berat Badan Berlebih"
        recommended_goal = "deficit"
    else:
        category = "Normal Ideal"
        recommended_goal = "maintenance"

    targets = calculate_nutrition_targets(
        gender=gender,
        age=age,
        weight_kg=weight_kg,
        height_cm=height_cm,
        activity_factor=activity_factor,
        goal=recommended_goal,
    )
    return {
        "bmi": bmi,
        "bmi_category": category,
        "ideal_min_kg": ideal_min,
        "ideal_max_kg": ideal_max,
        "recommended_goal": recommended_goal,
        "targets": targets.__dict__,
    }


def scale_food_portion(
    *,
    food_name: str,
    grams: float,
    kcal_per_100g: float,
    protein_g: float,
    carbs_g: float,
    fat_g: float,
    fiber_g: float = 0.0,
) -> dict[str, object]:
    """Scale per-100g nutrition composition to exact requested grams."""
    safe_grams = max(1.0, float(grams))
    factor = safe_grams / 100.0
    return {
        "food_name": food_name,
        "grams": round(safe_grams, 1),
        "calories_kcal": round(kcal_per_100g * factor, 1),
        "protein_g": round(protein_g * factor, 1),
        "carbs_g": round(carbs_g * factor, 1),
        "fat_g": round(fat_g * factor, 1),
        "fiber_g": round(fiber_g * factor, 1),
    }


def _to_float(raw: object, default: float = 0.0) -> float:
    try:
        val = float(str(raw or "").strip())
        return round(max(0.0, val), 2)
    except ValueError:
        return default


@lru_cache(maxsize=1)
def load_tkpi_catalog() -> list[dict[str, object]]:
    """Load the cleaned 1,146-item TKPI dataset from backend/data/tkpi_clean.csv."""
    if not TKPI_CSV_PATH.is_file():
        return []

    rows: list[dict[str, object]] = []
    with TKPI_CSV_PATH.open("r", encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            name = str(row.get("food_name_original") or "").strip()
            if not name:
                continue
            rows.append(
                {
                    "source_code": str(row.get("food_id") or "").strip() or None,
                    "food_name": name,
                    "category": str(row.get("category_original") or "Umum").strip(),
                    "source": "TKPI",
                    "kcal_per_100g": _to_float(row.get("energy_kcal")),
                    "protein_g": _to_float(row.get("protein_g")),
                    "carbs_g": _to_float(row.get("carbohydrate_g")),
                    "fat_g": _to_float(row.get("fat_g")),
                    "fiber_g": _to_float(row.get("fiber_g")),
                }
            )
    return rows


def search_fallback_catalog(query: str, limit: int = 8) -> list[dict[str, object]]:
    """Search the full local 1,146-item TKPI catalog plus built-in fallback items."""
    combined = [*FALLBACK_TKPI_CATALOG, *load_tkpi_catalog()]
    q = query.strip().lower()
    if not q:
        return combined[:limit]

    name_prefix: list[dict[str, object]] = []
    name_contains: list[dict[str, object]] = []
    category_contains: list[dict[str, object]] = []
    seen: set[str] = set()

    for item in combined:
        fname = str(item["food_name"])
        key = fname.lower()
        if key in seen:
            continue
        cat = str(item["category"]).lower()
        if key.startswith(q):
            seen.add(key)
            name_prefix.append(item)
        elif q in key:
            seen.add(key)
            name_contains.append(item)
        elif q in cat:
            seen.add(key)
            category_contains.append(item)

    return [*name_prefix, *name_contains, *category_contains][:limit]
