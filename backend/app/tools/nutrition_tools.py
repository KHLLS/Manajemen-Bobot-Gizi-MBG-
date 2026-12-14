"""Explicit LangChain @tool definitions for deterministic MBG calculations and MCP actions."""

from __future__ import annotations

import datetime as dt
import json
import re

from langchain_core.tools import tool

from ..nutrition import (
    calculate_nutrition_targets,
    generate_diet_recommendation,
    scale_food_portion,
)
from ..supabase_client import SupabaseClient
from ..web_search import search_nutrition_web

_TIME_RE = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")


@tool
def hitung_kebutuhan_gizi(
    gender: str,
    age: int,
    weight_kg: float,
    height_cm: float,
    activity_factor: float = 1.55,
    goal: str = "maintenance",
) -> str:
    """Hitung BMR (Mifflin-St Jeor), TDEE, IMT WHO Asia-Pasifik, serta target kalori, protein, karbohidrat, lemak, serat, dan air secara deterministik."""
    targets = calculate_nutrition_targets(
        gender=gender,
        age=age,
        weight_kg=weight_kg,
        height_cm=height_cm,
        activity_factor=activity_factor,
        goal=goal,
    )
    recommendation = generate_diet_recommendation(
        gender=gender,
        age=age,
        weight_kg=weight_kg,
        height_cm=height_cm,
        activity_factor=activity_factor,
    )
    return json.dumps(
        {
            "targets": targets.__dict__,
            "bmi": recommendation["bmi"],
            "bmi_category": recommendation["bmi_category"],
            "ideal_weight_kg": f"{recommendation['ideal_min_kg']}-{recommendation['ideal_max_kg']}",
            "recommended_goal": recommendation["recommended_goal"],
        },
        ensure_ascii=False,
    )


@tool
def cari_nutrisi_pangan(query: str, limit: int = 5) -> str:
    """Cari nilai energi dan makronutrien bahan pangan per 100 gram dari database TKPI/USDA/OFF di Supabase."""
    safe_limit = max(1, min(10, int(limit)))
    rows = SupabaseClient().search_nutrition_hybrid(query, limit=safe_limit)
    return json.dumps(
        {"query": query, "count": len(rows), "items": rows},
        ensure_ascii=False,
    )


@tool
def hitung_porsi_makan(
    food_name: str,
    grams: float,
    kcal_per_100g: float,
    protein_g: float,
    carbs_g: float,
    fat_g: float,
    fiber_g: float = 0.0,
) -> str:
    """Konversi komposisi nutrisi bahan pangan per 100g menjadi takaran gram aktual yang dikonsumsi user."""
    scaled = scale_food_portion(
        food_name=food_name,
        grams=grams,
        kcal_per_100g=kcal_per_100g,
        protein_g=protein_g,
        carbs_g=carbs_g,
        fat_g=fat_g,
        fiber_g=fiber_g,
    )
    return json.dumps(scaled, ensure_ascii=False)


@tool
def jadwalkan_pengingat_kalender(
    title: str,
    time_wib: str,
    meal_note: str = "",
) -> str:
    """Validasi jam HH:MM WIB dan buat payload pengingat jadwal makan atau meal prep untuk Google Calendar MCP dan OpenWA."""
    cleaned_time = time_wib.strip()
    if not _TIME_RE.match(cleaned_time):
        return json.dumps(
            {
                "status": "invalid_time",
                "error": "Format jam harus HH:MM (00:00 sampai 23:59 WIB).",
            },
            ensure_ascii=False,
        )

    event_payload = {
        "status": "scheduled_ready",
        "provider": "google_calendar_mcp",
        "title": title.strip() or "Pengingat Makan MBG",
        "time_wib": cleaned_time,
        "timezone": "Asia/Jakarta",
        "meal_note": meal_note.strip(),
    }
    return json.dumps(event_payload, ensure_ascii=False)


@tool
def catat_preferensi_user(
    content: str,
    kind: str = "fact",
    key: str = "",
    memory_type: str = "preference",
    expires_in_days: int = 0,
) -> str:
    """Simpan aturan, fakta diri, atau kejadian penting yang diucapkan langsung oleh user (bukan dari hasil pencarian web/tool).
    - kind: 'rule' (aturan tetap mis. jangan hambar, hindari alergen), 'fact' (fakta tunggal mis. nickname, jam_makan, selera_utama), atau 'episode' (kejadian/riwayat tertentu).
    - key: kunci singkat snake_case untuk fact/rule tunggal agar pembaruan menggantikan nilai lama (mis. nickname, flavor_preference, meal_time, allergy).
    - expires_in_days: isi > 0 jika hanya berlaku sementara (mis. 7 hari)."""
    safe_kind = kind.strip().lower()
    if safe_kind not in {"rule", "fact", "episode"}:
        safe_kind = "fact"
    safe_type = memory_type.strip().lower()
    if safe_type not in {"preference", "habit", "dislike"}:
        safe_type = "dislike" if safe_kind == "rule" else "preference"
    safe_key = re.sub(r"[^a-z0-9_]", "_", key.strip().lower())[:64] if key.strip() else ""
    cleaned_content = content.strip()[:300]
    if not cleaned_content:
        return json.dumps({"status": "ignored", "reason": "Konten memori kosong."}, ensure_ascii=False)

    expires_at = None
    if expires_in_days and expires_in_days > 0:
        expires_at = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(days=min(365, int(expires_in_days)))).isoformat()

    return json.dumps(
        {
            "status": "memory_captured",
            "kind": safe_kind,
            "key": safe_key or None,
            "memory_type": safe_type,
            "content": cleaned_content,
            "expires_at": expires_at,
        },
        ensure_ascii=False,
    )


@tool
def lupakan_preferensi_user(
    query: str = "",
    key: str = "",
) -> str:
    """Hapus permanen memori user ketika user meminta melupakan sesuatu (mis. 'lupakan kalau aku suka kopi')."""
    cleaned_query = query.strip()[:160]
    cleaned_key = re.sub(r"[^a-z0-9_]", "_", key.strip().lower())[:64] if key.strip() else ""
    if not cleaned_query and not cleaned_key:
        return json.dumps({"status": "ignored", "reason": "Kata kunci memori yang dilupakan kosong."}, ensure_ascii=False)
    return json.dumps(
        {
            "status": "memory_forget_requested",
            "query": cleaned_query or None,
            "key": cleaned_key or None,
        },
        ensure_ascii=False,
    )


@tool
def catat_makan_harian(
    food_name: str,
    grams: float,
    calories_kcal: float,
    protein_g: float,
    carbs_g: float = 0.0,
    fat_g: float = 0.0,
    sugar_g: float = 0.0,
    sodium_mg: float = 0.0,
    fiber_g: float = 0.0,
    meal_type: str = "makan_malam",
) -> str:
    """Catat makanan yang sudah dimakan user ke log harian dan perbarui sisa kalori, protein, serta batas WHO (gula/natrium/serat). meal_type wajib salah satu dari: sarapan, makan_siang, camilan, makan_malam."""
    cleaned_name = food_name.strip()[:160]
    if not cleaned_name:
        return json.dumps({"status": "ignored", "reason": "Nama makanan kosong."}, ensure_ascii=False)

    mt = meal_type.strip().lower().replace(" ", "_")
    if mt not in {"sarapan", "makan_siang", "camilan", "makan_malam"}:
        mt = "makan_malam"

    return json.dumps(
        {
            "status": "food_logged",
            "food_name": cleaned_name,
            "grams": round(max(1.0, float(grams)), 1),
            "calories_kcal": round(max(0.0, float(calories_kcal)), 1),
            "protein_g": round(max(0.0, float(protein_g)), 1),
            "carbs_g": round(max(0.0, float(carbs_g)), 1),
            "fat_g": round(max(0.0, float(fat_g)), 1),
            "sugar_g": round(max(0.0, float(sugar_g)), 1),
            "sodium_mg": round(max(0.0, float(sodium_mg))),
            "fiber_g": round(max(0.0, float(fiber_g)), 1),
            "meal_type": mt,
        },
        ensure_ascii=False,
    )


@tool
def cari_nutrisi_web(query: str, max_results: int = 3) -> str:
    """Cari referensi nilai gizi aktual dari web ketika makanan atau merek kemasan tidak ditemukan di katalog utama."""
    res = search_nutrition_web(query, max_results=max(1, min(5, int(max_results))))
    return json.dumps(res, ensure_ascii=False)


@tool
def kirim_pesan_telegram(message: str) -> str:
    """Kirim ringkasan log makan hari ini, status gizi, atau pesan pengingat ke Telegram pribadi user (hanya jika akun Telegram sudah ditautkan)."""
    cleaned = message.strip()[:3500]
    if not cleaned:
        return json.dumps({"status": "ignored", "reason": "Isi pesan kosong."}, ensure_ascii=False)
    return json.dumps({"status": "telegram_send_ready", "message": cleaned}, ensure_ascii=False)


@tool
def lihat_profil_user() -> str:
    """Ambil data profil tubuh lengkap pengguna (jenis kelamin, usia, berat, tinggi, aktivitas, tujuan, target kalori/protein, pantangan, jam makan) dari database."""
    return json.dumps({"status": "profile_lookup_ready"}, ensure_ascii=False)


ALL_TOOLS = [
    lihat_profil_user,
    hitung_kebutuhan_gizi,
    cari_nutrisi_pangan,
    cari_nutrisi_web,
    hitung_porsi_makan,
    jadwalkan_pengingat_kalender,
    catat_preferensi_user,
    lupakan_preferensi_user,
    catat_makan_harian,
    kirim_pesan_telegram,
]

TOOLS_BY_NAME = {tool_fn.name: tool_fn for tool_fn in ALL_TOOLS}
