"""FastAPI entrypoint exposing MBG Deterministic App API, LangGraph AI Agent, and Webhooks."""

from __future__ import annotations

import hmac
import json
import os
import re
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Literal
from urllib.parse import urlparse
from uuid import UUID

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from .adapters import OpenWAAdapter, TelegramAdapter
from .agent import get_audit_events, run_nutrition_agent
from .auth import AuthenticatedUser, check_rate_limit, require_admin, require_user
from .calendar_oauth import (
    build_calendar_auth_url,
    create_google_calendar_event,
    exchange_calendar_code,
    issue_calendar_state,
    refresh_calendar_access_token,
    verify_and_consume_calendar_state,
)
from .config import get_ai_settings_snapshot, get_settings, update_ai_settings
from .food_analyzer import ImageValidationError, analyze_food_photo, analyze_food_text
from .llm import LLMGatewayError
from .nutrition import calculate_nutrition_targets, generate_diet_recommendation
from .supabase_client import SupabaseClient
from .tools import ALL_TOOLS

_OTP_RE = re.compile(r"^(?:/(?:link|start)\s+)?(\d{6})$")
# shortcut: in-memory OAuth access token cache per user_id when SUPABASE_SERVICE_ROLE_KEY is unset
_CALENDAR_TOKENS: dict[str, dict[str, Any]] = {}

_ENABLE_DOCS = os.getenv("ENABLE_API_DOCS", "false").strip().lower() in {"1", "true", "yes"}

app = FastAPI(
    title="MBG Nutrition Backend",
    version="0.1.0",
    description="Deterministic Nutrition API, LangChain + LangGraph Orchestrator, and Webhooks (OpenWA/Telegram).",
    docs_url="/docs" if _ENABLE_DOCS else None,
    redoc_url="/redoc" if _ENABLE_DOCS else None,
    openapi_url="/openapi.json" if _ENABLE_DOCS else None,
)


@app.middleware("http")
async def add_security_headers(request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    return response

_EXTRA_ORIGINS = [
    origin.strip().rstrip("/")
    for origin in os.getenv("ALLOWED_ORIGINS", "").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "https://mbg-nutrition.vercel.app",
        *_EXTRA_ORIGINS,
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class CalculateNutritionRequest(BaseModel):
    gender: str = Field(default="male")
    age: int = Field(default=28, ge=10, le=110)
    weight_kg: float = Field(default=72.0, ge=25.0, le=300.0)
    height_cm: float = Field(default=173.0, ge=90.0, le=250.0)
    activity_factor: float = Field(default=1.375, ge=1.1, le=2.2)
    goal: str = Field(default="deficit")


class AskRequest(BaseModel):
    question: str = Field(default="", max_length=2000)
    history: list[dict[str, Any]] = Field(default_factory=list)
    user_context: dict[str, Any] = Field(default_factory=dict)
    session_start_iso: str | None = Field(default=None, max_length=40)
    image_base64: str | None = Field(default=None, max_length=8_000_000)
    image_mime: str | None = Field(default="image/jpeg", max_length=64)


class ChatTitleRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=500)


class LinkCodeRequest(BaseModel):
    user_id: str = Field(..., min_length=1)
    channel: str = Field(..., pattern="^(openwa|telegram)$")


class AnalyzeFoodTextRequest(BaseModel):
    food_name: str = Field(..., min_length=1, max_length=200)
    weight_grams: float | None = Field(default=None, ge=5.0, le=2000.0)


class AnalyzeFoodPhotoRequest(BaseModel):
    image_base64: str = Field(..., min_length=16, max_length=8_000_000)
    mime_type: str | None = Field(default="image/jpeg")
    weight_grams: float | None = Field(default=None, ge=5.0, le=2000.0)


class CalendarExchangeRequest(BaseModel):
    code: str = Field(..., min_length=4)
    state: str = Field(..., min_length=16)
    user_id: str | None = None


class CalendarEventRequest(BaseModel):
    user_id: str | None = None
    provider_token: str | None = None
    title: str = Field(default="Pengingat Makan Malam MBG")
    time_wib: str = Field(default="19:00", pattern=r"^([01]\d|2[0-3]):([0-5]\d)$")
    meal_note: str = Field(default="")


class AdminNutritionItemPayload(BaseModel):
    food_name: str = Field(..., min_length=1, max_length=160)
    source: str = Field(default="TKPI", pattern="^(TKPI|USDA|OFF)$")
    category: str | None = Field(default="Umum")
    kcal_per_100g: float = Field(..., ge=0.0, le=2000.0)
    protein_g: float = Field(default=0.0, ge=0.0, le=500.0)
    carbs_g: float = Field(default=0.0, ge=0.0, le=500.0)
    fat_g: float = Field(default=0.0, ge=0.0, le=500.0)
    fiber_g: float = Field(default=0.0, ge=0.0, le=500.0)


class AdminAiSettingsPayload(BaseModel):
    provider_mode: str | None = None
    base_url: str | None = None
    model: str | None = None
    guardrail_model: str | None = None
    session_id: str | None = None
    api_key: str | None = None
    fallback_base_url: str | None = None
    fallback_model: str | None = None
    fallback_guardrail_model: str | None = None
    embedding_model: str | None = None
    fallback_api_key: str | None = None
    tavily_api_key: str | None = None


class AdminAiTestPayload(BaseModel):
    target: Literal["primary", "fallback"] = "primary"
    provider_mode: str | None = None
    base_url: str | None = None
    model: str | None = None
    api_key: str | None = None


_SAFE_ASK_CONTEXT_KEYS = frozenset(
    {
        "name",
        "gender",
        "age",
        "weight_kg",
        "height_cm",
        "activity_factor",
        "goal",
        "target_kcal",
        "remaining_kcal",
        "remaining_protein_g",
        "consumed_sugar_g",
        "consumed_sodium_mg",
        "consumed_fiber_g",
        "today_foods",
        "allergies",
        "preferred_meal_time",
    }
)


_NUMERIC_CONTEXT_KEYS = frozenset(
    {
        "age",
        "weight_kg",
        "height_cm",
        "activity_factor",
        "target_kcal",
        "remaining_kcal",
        "remaining_protein_g",
        "consumed_sugar_g",
        "consumed_sodium_mg",
        "consumed_fiber_g",
    }
)


def _resolve_ask_context(payload: AskRequest, user: AuthenticatedUser) -> dict[str, Any]:
    raw_ctx = payload.user_context if isinstance(payload.user_context, dict) else {}
    ctx: dict[str, Any] = {}
    for k in _SAFE_ASK_CONTEXT_KEYS:
        if k not in raw_ctx:
            continue
        val = raw_ctx[k]
        if k in _NUMERIC_CONTEXT_KEYS:
            try:
                num = float(val)
            except (TypeError, ValueError):
                continue
            if num == num:  # reject NaN
                ctx[k] = num
        elif k in {"allergies", "today_foods"}:
            if isinstance(val, list):
                ctx[k] = val
        else:
            ctx[k] = val
    ctx["user_id"] = user.user_id
    ctx["user_jwt"] = user.jwt
    sb = SupabaseClient()
    db_memories = sb.list_user_memories(
        user_id=user.user_id,
        user_jwt=user.jwt,
        limit=25,
    )
    episodes = sb.search_user_episodes(
        user_id=user.user_id,
        query=payload.question,
        user_jwt=user.jwt,
        limit=4,
        existing_memories=db_memories,
    )
    ctx["memories"] = db_memories or []
    ctx["_existing_memories"] = db_memories or []
    ctx["episodes"] = episodes or []
    if sb.configured:
        remote_prof = sb.get_user_profile(user_id=user.user_id, user_jwt=user.jwt)
        for pk in (
            "name",
            "gender",
            "age",
            "weight_kg",
            "height_cm",
            "activity_factor",
            "goal",
            "target_kcal",
            "preferred_meal_time",
            "allergies",
        ):
            if (pk not in ctx or ctx.get(pk) in (None, "", [])) and remote_prof.get(pk) not in (None, "", []):
                ctx[pk] = remote_prof[pk]
        ctx["today_foods"] = sb.list_today_food_logs(
            user_id=user.user_id,
            user_jwt=user.jwt,
            limit=15,
        )
    if sb.configured:
        # Never trust client-supplied assistant turns when server-side chat_messages is active
        history = sb.list_chat_messages(
            user_id=user.user_id,
            channel="web",
            limit=12,
            user_jwt=user.jwt,
            since_iso=payload.session_start_iso,
        )
    else:
        history = [
            m
            for m in (payload.history or [])
            if isinstance(m, dict) and m.get("role") == "user"
        ]
    ctx["_resolved_history"] = history
    return ctx


def _verify_webhook_secret(header_val: str | None, expected: str, provider: str) -> None:
    if not expected:
        raise HTTPException(status_code=503, detail=f"{provider} webhook secret belum dikonfigurasi.")
    if not header_val or not hmac.compare_digest(header_val, expected):
        raise HTTPException(status_code=401, detail=f"Invalid {provider} webhook secret")


def _sse_event(event: str, data: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "mbg-backend",
    }


@app.post("/api/nutrition/calculate")
def calculate_nutrition(payload: CalculateNutritionRequest) -> dict[str, Any]:
    check_rate_limit("public:nutrition_calculate", max_requests=60, window_s=60)
    targets = calculate_nutrition_targets(
        gender=payload.gender,
        age=payload.age,
        weight_kg=payload.weight_kg,
        height_cm=payload.height_cm,
        activity_factor=payload.activity_factor,
        goal=payload.goal,
    )
    recommendation = generate_diet_recommendation(
        gender=payload.gender,
        age=payload.age,
        weight_kg=payload.weight_kg,
        height_cm=payload.height_cm,
        activity_factor=payload.activity_factor,
    )
    return {
        "targets": targets.__dict__,
        "recommendation": recommendation,
    }


@app.get("/api/nutrition/search")
def search_nutrition(
    q: str = Query(default="", max_length=120),
    limit: int = Query(default=8, ge=1, le=25),
) -> dict[str, Any]:
    check_rate_limit("public:nutrition_search", max_requests=60, window_s=60)
    items = SupabaseClient().search_nutrition_hybrid(q, limit=limit)
    return {"query": q, "count": len(items), "items": items}


@app.post("/api/nutrition/analyze-text")
def analyze_custom_food_text(
    payload: AnalyzeFoodTextRequest,
    user: AuthenticatedUser = Depends(require_user),
) -> dict[str, Any]:
    check_rate_limit(f"analyze:{user.user_id}", max_requests=25)
    return analyze_food_text(
        food_name=payload.food_name,
        weight_grams=payload.weight_grams,
    )


@app.post("/api/nutrition/analyze-photo")
def analyze_custom_food_photo(
    payload: AnalyzeFoodPhotoRequest,
    user: AuthenticatedUser = Depends(require_user),
) -> dict[str, Any]:
    check_rate_limit(f"photo:{user.user_id}", max_requests=15)
    try:
        return analyze_food_photo(
            image_base64=payload.image_base64,
            mime_type=payload.mime_type,
            weight_grams=payload.weight_grams,
        )
    except ImageValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except LLMGatewayError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.post("/api/channels/link-code")
def create_channel_link_code(
    payload: LinkCodeRequest,
    user: AuthenticatedUser = Depends(require_user),
) -> dict[str, Any]:
    check_rate_limit(f"otp:{user.user_id}", max_requests=10)
    return SupabaseClient().create_channel_link_code(
        user_id=user.user_id,
        channel=payload.channel,
        user_jwt=user.jwt,
    )


@app.get("/api/chat/history")
def get_chat_history(
    channel: str = "web",
    limit: int = 20,
    user: AuthenticatedUser = Depends(require_user),
) -> dict[str, Any]:
    check_rate_limit(f"chat_history:{user.user_id}", max_requests=30)
    messages = SupabaseClient().list_chat_messages(
        user_id=user.user_id,
        channel=channel,
        limit=limit,
        user_jwt=user.jwt,
    )
    return {"messages": messages}


@app.post("/api/chat/title")
def generate_chat_title(
    payload: ChatTitleRequest,
    user: AuthenticatedUser = Depends(require_user),
) -> dict[str, str]:
    check_rate_limit(f"chat_title:{user.user_id}", max_requests=30)
    raw_msg = " ".join(payload.message.strip().split())
    fallback = (raw_msg[:42].rstrip() + "...") if len(raw_msg) > 42 else raw_msg
    fallback = fallback[:1].upper() + fallback[1:] if fallback else "Sesi Chat MBG"
    cfg = get_settings()
    try:
        from app.llm import chat_completion, has_llm_provider

        if has_llm_provider(cfg):
            res = chat_completion(
                [
                    {
                        "role": "system",
                        "content": (
                            "Buat judul sangat singkat (3 sampai 5 kata) dalam bahasa Indonesia "
                            "yang merangkum topik pesan user untuk daftar riwayat chat gizi. "
                            "Jawab HANYA teks judulnya tanpa tanda kutip, tanpa titik, dan tanpa karakter em-dash."
                        ),
                    },
                    {"role": "user", "content": raw_msg[:300]},
                ],
                model=cfg.fast_model,
                temperature=0.2,
                max_tokens=24,
                settings=cfg,
            )
            title = str(res.get("content") or "").strip().strip('"\'.,:;!?')
            title = " ".join(title.replace("\u2014", "-").split())[:52].strip()
            if len(title) >= 3:
                return {"title": title}
    except Exception:
        pass
    return {"title": fallback}


def _infer_meal_type_from_text_or_wib(caption: str = "") -> str:
    low = (caption or "").lower()
    if any(k in low for k in ("sarapan", "pagi", "breakfast")):
        return "sarapan"
    if any(k in low for k in ("siang", "lunch")):
        return "makan_siang"
    if any(k in low for k in ("malam", "dinner")):
        return "makan_malam"
    if any(k in low for k in ("camilan", "cemilan", "snack", "ngemil")):
        return "camilan"
    wib_hour = datetime.now(timezone(timedelta(hours=7))).hour
    if 5 <= wib_hour <= 10:
        return "sarapan"
    if 11 <= wib_hour <= 15:
        return "makan_siang"
    if 16 <= wib_hour <= 22:
        return "makan_malam"
    return "camilan"


def _download_telegram_file_base64(file_id: str, bot_token: str) -> tuple[str | None, str]:
    """Download a Telegram photo/image file via Bot API getFile and return (base64, mime_type)."""
    import base64 as _b64

    if not file_id or not bot_token:
        return None, "image/jpeg"
    try:
        with httpx.Client(timeout=15.0) as client:
            meta_resp = client.get(
                f"https://api.telegram.org/bot{bot_token}/getFile",
                params={"file_id": file_id},
            )
            if meta_resp.status_code >= 400:
                return None, "image/jpeg"
            meta = meta_resp.json()
            file_info = meta.get("result") if isinstance(meta, dict) else None
            file_path = str((file_info or {}).get("file_path") or "").lstrip("/")
            file_size = int((file_info or {}).get("file_size") or 0)
            if not file_path or file_size > 6_000_000:
                return None, "image/jpeg"
            dl_resp = client.get(f"https://api.telegram.org/file/bot{bot_token}/{file_path}")
            if dl_resp.status_code >= 400 or len(dl_resp.content) > 6_000_000:
                return None, "image/jpeg"
            low_path = file_path.lower()
            mime = "image/png" if low_path.endswith(".png") else ("image/webp" if low_path.endswith(".webp") else "image/jpeg")
            return _b64.b64encode(dl_resp.content).decode("ascii"), mime
    except (httpx.HTTPError, ValueError):
        return None, "image/jpeg"


def _analyze_and_log_chat_photo(
    *,
    image_base64: str,
    mime_type: str,
    caption: str,
    user_id: str | None,
    user_jwt: str | None,
    channel: str,
    from_webhook: bool,
    ctx: dict[str, Any],
) -> tuple[bool, list[dict[str, Any]], str, dict[str, Any]]:
    """Analyze a chat photo, auto-log detected food items to food_logs, update ctx, and build prompt context."""
    analyzed = analyze_food_photo(image_base64, mime_type or "image/jpeg")
    if not analyzed.get("is_food"):
        reason = str(analyzed.get("reason") or "Foto tidak terdeteksi berisi makanan atau minuman.")
        return False, [], reason, analyzed

    raw_items = analyzed.get("items") if isinstance(analyzed.get("items"), list) and analyzed.get("items") else [analyzed]
    meal_type = _infer_meal_type_from_text_or_wib(caption)
    sb = SupabaseClient()
    logged_items: list[dict[str, Any]] = []
    total_kcal = 0.0
    total_pro = 0.0
    lines: list[str] = []

    for it in raw_items:
        if not isinstance(it, dict):
            continue
        fname = str(it.get("food_name") or analyzed.get("food_name") or "Makanan").strip()
        grams = float(it.get("grams") or 100.0)
        kcal = float(it.get("calories_kcal") or 0.0)
        pro = float(it.get("protein_g") or 0.0)
        carbs = float(it.get("carbs_g") or 0.0)
        fat = float(it.get("fat_g") or 0.0)
        sugar = float(it.get("sugar_g") or 0.0)
        sodium = float(it.get("sodium_mg") or 0.0)
        fiber = float(it.get("fiber_g") or 0.0)
        persisted = False
        if user_id and sb.configured and (user_jwt or from_webhook):
            persisted = sb.insert_food_log(
                user_id=user_id,
                food_name=fname,
                grams=grams,
                calories_kcal=kcal,
                protein_g=pro,
                carbs_g=carbs,
                fat_g=fat,
                sugar_g=sugar,
                sodium_mg=sodium,
                fiber_g=fiber,
                meal_type=meal_type,
                channel=channel,
                user_jwt=user_jwt,
                from_webhook=from_webhook,
            )
        total_kcal += kcal
        total_pro += pro
        item_record = {
            "food_name": fname,
            "grams": round(grams, 1),
            "calories_kcal": round(kcal, 1),
            "protein_g": round(pro, 1),
            "carbs_g": round(carbs, 1),
            "fat_g": round(fat, 1),
            "sugar_g": round(sugar, 1),
            "sodium_mg": round(sodium),
            "fiber_g": round(fiber, 1),
            "meal_type": meal_type,
            "persisted": persisted,
        }
        logged_items.append(item_record)
        lines.append(
            f"- {fname} ({round(grams)} g): {round(kcal)} kkal, protein {round(pro, 1)} g, "
            f"karbo {round(carbs, 1)} g, lemak {round(fat, 1)} g, gula {round(sugar, 1)} g, natrium {round(sodium)} mg"
        )

    if isinstance(ctx.get("remaining_kcal"), (int, float)):
        ctx["remaining_kcal"] = max(0, round(float(ctx["remaining_kcal"]) - total_kcal))
    if isinstance(ctx.get("remaining_protein_g"), (int, float)):
        ctx["remaining_protein_g"] = max(0, round(float(ctx["remaining_protein_g"]) - total_pro))
    existing_today = list(ctx.get("today_foods") or [])
    ctx["today_foods"] = [
        {
            "meal_type": it["meal_type"],
            "food_name": it["food_name"],
            "portion_gram": it["grams"],
            "calories_kcal": it["calories_kcal"],
            "protein_g": it["protein_g"],
            "carbs_g": it["carbs_g"],
            "fat_g": it["fat_g"],
            "sugar_g": it["sugar_g"],
            "sodium_mg": it["sodium_mg"],
            "fiber_g": it["fiber_g"],
        }
        for it in logged_items
    ] + existing_today

    persisted_note = (
        "Seluruh item di atas SUDAH otomatis dicatat ke log makan hari ini (JANGAN panggil catat_makan_harian lagi untuk foto ini)."
        if any(it["persisted"] for it in logged_items)
        else "Item di atas sudah dianalisis dari foto."
    )
    user_note = f"Pesan/pertanyaan tambahan dari user: {caption}" if caption.strip() else "User mengirim foto makanan ini tanpa teks tambahan."
    prompt_question = (
        f"User baru saja mengirim foto makanan. Hasil analisis foto:\n"
        + "\n".join(lines)
        + f"\nTotal dari foto: {round(total_kcal)} kkal, protein {round(total_pro, 1)} g (waktu makan: {meal_type}).\n"
        + f"{persisted_note}\n"
        + f"{user_note}\n"
        + "Sampaikan ringkasan gizi yang hangat, konfirmasi bahwa makanan sudah dicatat ke log harian, sebutkan sisa kalori & protein hari ini, dan jawab pertanyaan tambahan user bila ada."
    )
    return True, logged_items, prompt_question, analyzed


@app.post("/ask")
def ask_assistant(
    payload: AskRequest,
    user: AuthenticatedUser = Depends(require_user),
) -> dict[str, Any]:
    check_rate_limit(f"ask:{user.user_id}", max_requests=30)
    if not payload.question.strip() and not payload.image_base64:
        raise HTTPException(status_code=422, detail="Pertanyaan atau foto makanan harus diisi.")
    ctx = _resolve_ask_context(payload, user)
    history = ctx.pop("_resolved_history", payload.history)

    photo_logged: list[dict[str, Any]] = []
    effective_question = payload.question.strip()
    if payload.image_base64:
        try:
            is_food, photo_logged, photo_prompt_or_err, _ = _analyze_and_log_chat_photo(
                image_base64=payload.image_base64,
                mime_type=payload.image_mime or "image/jpeg",
                caption=effective_question,
                user_id=user.user_id,
                user_jwt=user.jwt,
                channel="web",
                from_webhook=False,
                ctx=ctx,
            )
        except ImageValidationError as exc:
            return {
                "answer": f"Foto belum bisa diproses: {exc}",
                "gate_allowed": True,
                "route_tier": "fast",
                "tools_used": [],
                "new_memories": [],
                "logged_foods": [],
            }
        except LLMGatewayError:
            return {
                "answer": "Layanan analisis foto sedang sibuk. Coba lagi sebentar.",
                "gate_allowed": True,
                "route_tier": "fast",
                "tools_used": [],
                "new_memories": [],
                "logged_foods": [],
            }
        if not is_food:
            return {
                "answer": photo_prompt_or_err,
                "gate_allowed": True,
                "route_tier": "fast",
                "tools_used": [],
                "new_memories": [],
                "logged_foods": [],
            }
        effective_question = photo_prompt_or_err

    result = run_nutrition_agent(
        effective_question,
        history=history,
        user_context=ctx,
    )
    if photo_logged:
        result["logged_foods"] = [*photo_logged, *(result.get("logged_foods") or [])]
    if result.get("gate_allowed", True) and result.get("answer"):
        sb = SupabaseClient()
        sb.save_chat_message(
            user_id=user.user_id,
            role="user",
            content=payload.question.strip() or "[Foto makanan dikirim]",
            channel="web",
            user_jwt=user.jwt,
        )
        sb.save_chat_message(
            user_id=user.user_id,
            role="assistant",
            content=str(result["answer"]),
            channel="web",
            user_jwt=user.jwt,
        )
    return result


@app.post("/ask/stream")
def ask_assistant_stream(
    payload: AskRequest,
    user: AuthenticatedUser = Depends(require_user),
) -> StreamingResponse:
    import inspect
    import queue
    import threading

    check_rate_limit(f"ask:{user.user_id}", max_requests=30)
    if not payload.question.strip() and not payload.image_base64:
        raise HTTPException(status_code=422, detail="Pertanyaan atau foto makanan harus diisi.")
    ctx = _resolve_ask_context(payload, user)
    history = ctx.pop("_resolved_history", payload.history)

    def _generate():
        event_q: queue.Queue[tuple[str, Any]] = queue.Queue()
        event_q.put(("status", {"stage": "photo" if payload.image_base64 else "processing", "tool": None}))

        def _worker() -> None:
            try:
                photo_logged: list[dict[str, Any]] = []
                effective_question = payload.question.strip()
                if payload.image_base64:
                    try:
                        is_food, photo_logged, photo_prompt_or_err, _ = _analyze_and_log_chat_photo(
                            image_base64=payload.image_base64,
                            mime_type=payload.image_mime or "image/jpeg",
                            caption=effective_question,
                            user_id=user.user_id,
                            user_jwt=user.jwt,
                            channel="web",
                            from_webhook=False,
                            ctx=ctx,
                        )
                    except ImageValidationError as exc:
                        event_q.put(
                            (
                                "result",
                                {
                                    "answer": f"Foto belum bisa diproses: {exc}",
                                    "gate_allowed": True,
                                    "route_tier": "fast",
                                    "tools_used": [],
                                    "new_memories": [],
                                    "logged_foods": [],
                                },
                            )
                        )
                        return
                    except LLMGatewayError:
                        event_q.put(
                            (
                                "result",
                                {
                                    "answer": "Layanan analisis foto sedang sibuk. Coba lagi sebentar.",
                                    "gate_allowed": True,
                                    "route_tier": "fast",
                                    "tools_used": [],
                                    "new_memories": [],
                                    "logged_foods": [],
                                },
                            )
                        )
                        return
                    if not is_food:
                        event_q.put(
                            (
                                "result",
                                {
                                    "answer": photo_prompt_or_err,
                                    "gate_allowed": True,
                                    "route_tier": "fast",
                                    "tools_used": [],
                                    "new_memories": [],
                                    "logged_foods": [],
                                },
                            )
                        )
                        return
                    effective_question = photo_prompt_or_err

                kwargs: dict[str, Any] = {
                    "history": history,
                    "user_context": ctx,
                }
                if "on_progress" in inspect.signature(run_nutrition_agent).parameters:
                    kwargs["on_progress"] = lambda stage, tool: event_q.put(
                        ("status", {"stage": stage, "tool": tool})
                    )
                res = run_nutrition_agent(effective_question, **kwargs)
                if photo_logged:
                    res["logged_foods"] = [*photo_logged, *(res.get("logged_foods") or [])]
                event_q.put(("result", res))
            except Exception as exc:
                event_q.put(("error", exc))

        worker_thread = threading.Thread(target=_worker, daemon=True)
        worker_thread.start()

        result: dict[str, Any] | None = None
        while True:
            try:
                ev_type, ev_data = event_q.get(timeout=0.5)
            except queue.Empty:
                if not worker_thread.is_alive():
                    break
                continue
            if ev_type == "status":
                yield _sse_event("status", ev_data)
            elif ev_type == "result":
                result = ev_data
                break
            elif ev_type == "error":
                raise ev_data

        if result is None:
            result = {
                "answer": "Maaf, terjadi gangguan saat memproses permintaan Anda.",
                "gate_allowed": True,
                "route_tier": "fast",
                "tools_used": [],
                "new_memories": [],
                "logged_foods": [],
            }

        if result.get("gate_allowed", True) and result.get("answer"):
            sb = SupabaseClient()
            sb.save_chat_message(
                user_id=user.user_id,
                role="user",
                content=payload.question.strip() or "[Foto makanan dikirim]",
                channel="web",
                user_jwt=user.jwt,
            )
            sb.save_chat_message(
                user_id=user.user_id,
                role="assistant",
                content=str(result["answer"]),
                channel="web",
                user_jwt=user.jwt,
            )
        yield _sse_event(
            "meta",
            {
                "route_tier": result.get("route_tier", "fast"),
                "tools_used": result.get("tools_used", []),
                "new_memories": result.get("new_memories", []),
                "logged_foods": result.get("logged_foods", []),
            },
        )
        answer = str(result.get("answer") or "")
        chunk_size = 16
        for i in range(0, len(answer), chunk_size):
            yield _sse_event("token", {"chunk": answer[i : i + chunk_size]})
            if i + chunk_size < len(answer):
                time.sleep(0.014)
        yield _sse_event("done", result)

    return StreamingResponse(
        _generate(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "X-Accel-Buffering": "no",
        },
    )


def _handle_channel_webhook(adapter: Any, payload: dict[str, Any]) -> dict[str, Any]:
    inbound = adapter.parse_webhook(payload)
    if not inbound:
        return {"ignored": True, "reason": "empty_or_non_text_message"}

    sb = SupabaseClient()
    try:
        check_rate_limit(f"webhook_msg:{inbound.channel}:{inbound.sender_id}", max_requests=30, window_s=60)
    except HTTPException:
        return {
            **adapter.format_reply(inbound.sender_id, "Terlalu banyak pesan dalam waktu singkat. Coba lagi sebentar."),
            "meta": {"type": "rate_limited"},
        }

    otp_match = _OTP_RE.match(inbound.text.strip())
    if otp_match:
        try:
            check_rate_limit(f"webhook_otp:{inbound.channel}:{inbound.sender_id}", max_requests=5, window_s=300)
        except HTTPException:
            return {
                **adapter.format_reply(
                    inbound.sender_id,
                    "Terlalu banyak percobaan kode OTP. Silakan tunggu 5 menit lalu coba lagi.",
                ),
                "meta": {"type": "otp_rate_limited", "linked": False},
            }
        linked = sb.verify_channel_link_code(
            channel=inbound.channel,
            external_id=inbound.sender_id,
            code=otp_match.group(1),
        )
        reply = (
            "Akun MBG Anda berhasil ditautkan. Anda sekarang bisa catat makan atau tanya sisa kalori langsung dari sini."
            if linked.get("linked")
            else str(linked.get("reason") or "Kode OTP tidak valid.")
        )
        return {**adapter.format_reply(inbound.sender_id, reply), "meta": {"type": "otp_link", **linked}}

    linked_ctx = sb.resolve_channel_user(channel=inbound.channel, external_id=inbound.sender_id)
    ctx = {**linked_ctx, "channel": inbound.channel, "sender_id": inbound.sender_id}
    channel_history: list[dict[str, str]] = []
    uid = str(linked_ctx["user_id"]) if linked_ctx.get("user_id") else None

    if not uid:
        channel_label = "WhatsApp" if inbound.channel == "openwa" else "Telegram"
        template_reply = (
            f"Akun {channel_label} Anda belum tertaut dengan MBG.\n\n"
            "Untuk mulai memakai Asisten MBG, buka aplikasi web MBG -> menu Asisten & Kanal -> "
            "buat kode OTP 6 digit -> kirim kodenya ke chat ini."
        )
        return {
            **adapter.format_reply(inbound.sender_id, template_reply),
            "meta": {"type": "unlinked_template", "linked_user": False},
        }

    image_b64 = inbound.image_base64
    image_mime = inbound.mime_type or "image/jpeg"
    if not image_b64 and inbound.channel == "telegram" and inbound.media_file_id:
        bot_token = get_settings().telegram_bot_token
        dl_b64, dl_mime = _download_telegram_file_base64(inbound.media_file_id, bot_token)
        if dl_b64:
            image_b64 = dl_b64
            image_mime = dl_mime
        else:
            return {
                **adapter.format_reply(
                    inbound.sender_id,
                    "Maaf, foto dari Telegram gagal diunduh. Coba kirim ulang foto dengan ukuran lebih kecil.",
                ),
                "meta": {"type": "photo_error"},
            }

    photo_logged: list[dict[str, Any]] = []
    effective_text = inbound.text
    if image_b64:
        try:
            is_food, photo_logged, photo_prompt_or_err, analyzed = _analyze_and_log_chat_photo(
                image_base64=image_b64,
                mime_type=image_mime,
                caption=inbound.text,
                user_id=uid,
                user_jwt=None,
                channel=inbound.channel,
                from_webhook=True,
                ctx=ctx,
            )
        except ImageValidationError as exc:
            return {**adapter.format_reply(inbound.sender_id, f"Foto belum bisa diproses: {exc}"), "meta": {"type": "photo_error"}}
        except LLMGatewayError:
            return {**adapter.format_reply(inbound.sender_id, "Layanan analisis foto sedang sibuk. Coba lagi sebentar."), "meta": {"type": "photo_error"}}

        if not is_food:
            return {
                **adapter.format_reply(inbound.sender_id, photo_prompt_or_err),
                "meta": {"type": "photo_analysis", **analyzed},
            }
        effective_text = photo_prompt_or_err

    if uid:
        mems = sb.list_user_memories(user_id=uid, limit=25, from_webhook=True)
        eps = sb.search_user_episodes(user_id=uid, query=inbound.text or effective_text, limit=4, from_webhook=True, existing_memories=mems)
        channel_history = sb.list_chat_messages(user_id=uid, channel=inbound.channel, limit=12, from_webhook=True)
        if mems:
            ctx["memories"] = mems
            ctx["_existing_memories"] = mems
        if eps:
            ctx["episodes"] = eps
        src_id = sb.save_chat_message(
            user_id=uid,
            role="user",
            content=inbound.text or "[Foto makanan dikirim]",
            channel=inbound.channel,
            from_webhook=True,
        )
        if src_id:
            ctx["source_message_id"] = src_id

    result = run_nutrition_agent(effective_text, history=channel_history, user_context=ctx)
    if uid and result.get("answer"):
        sb.save_chat_message(
            user_id=uid,
            role="assistant",
            content=str(result["answer"]),
            channel=inbound.channel,
            from_webhook=True,
        )
    return {
        **adapter.format_reply(inbound.sender_id, result["answer"]),
        "meta": {
            "type": "photo_analysis" if image_b64 else "chat",
            "route_tier": result["route_tier"],
            "tools_used": result["tools_used"],
            "linked_user": bool(uid),
            "logged_foods": photo_logged or result.get("logged_foods", []),
        },
    }


@app.post("/webhook/openwa")
def openwa_webhook(
    payload: dict[str, Any],
    x_openwa_secret: str | None = Header(default=None),
) -> dict[str, Any]:
    _verify_webhook_secret(x_openwa_secret, get_settings().openwa_webhook_secret, "OpenWA")
    return _handle_channel_webhook(OpenWAAdapter(), payload)


@app.post("/webhook/telegram")
def telegram_webhook(
    payload: dict[str, Any],
    x_telegram_bot_api_secret_token: str | None = Header(default=None),
) -> dict[str, Any]:
    _verify_webhook_secret(x_telegram_bot_api_secret_token, get_settings().telegram_webhook_secret, "Telegram")
    return _handle_channel_webhook(TelegramAdapter(), payload)


@app.get("/api/calendar/status")
def calendar_status(user: AuthenticatedUser = Depends(require_user)) -> dict[str, Any]:
    check_rate_limit(f"cal_status:{user.user_id}", max_requests=30, window_s=60)
    token_entry = _CALENDAR_TOKENS.get(user.user_id)
    has_cached = bool(
        token_entry
        and (token_entry.get("access_token") or token_entry.get("refresh_token"))
    )
    has_db_token = False
    if not has_cached:
        db_row = SupabaseClient().get_calendar_integration(user_id=user.user_id)
        has_db_token = bool((db_row or {}).get("encrypted_refresh_token"))
    return {"connected": has_cached or has_db_token}


@app.get("/api/calendar/auth-url")
def calendar_auth_url(user: AuthenticatedUser = Depends(require_user)) -> dict[str, Any]:
    check_rate_limit(f"cal_auth:{user.user_id}", max_requests=20, window_s=60)
    state = issue_calendar_state(user.user_id)
    return {**build_calendar_auth_url(state=state), "state": state}


@app.post("/api/calendar/exchange")
def calendar_exchange(
    payload: CalendarExchangeRequest,
    user: AuthenticatedUser = Depends(require_user),
) -> dict[str, Any]:
    check_rate_limit(f"cal_exchange:{user.user_id}", max_requests=10, window_s=60)
    if not verify_and_consume_calendar_state(payload.state, user.user_id):
        raise HTTPException(status_code=400, detail="State OAuth tidak valid atau kedaluwarsa.")
    exchanged = exchange_calendar_code(payload.code)
    if not exchanged.get("ok"):
        return exchanged

    _CALENDAR_TOKENS[user.user_id] = {
        **exchanged,
        "expires_at_ts": time.time() + float(exchanged.get("expires_in") or 3600),
    }
    persisted = SupabaseClient().save_calendar_integration(
        user_id=user.user_id,
        access_token=str(exchanged.get("access_token") or ""),
        refresh_token=exchanged.get("refresh_token"),
        expires_at=exchanged.get("expires_at"),
    )
    return {"ok": True, "connected": True, "persisted": persisted}


@app.post("/api/calendar/events")
def calendar_create_event(
    payload: CalendarEventRequest,
    user: AuthenticatedUser = Depends(require_user),
) -> dict[str, Any]:
    check_rate_limit(f"cal_events:{user.user_id}", max_requests=20, window_s=60)
    token_entry = _CALENDAR_TOKENS.get(user.user_id)
    is_cached_fresh = bool(
        token_entry and time.time() < float(token_entry.get("expires_at_ts") or 0) - 60
    )
    access_token = (
        (payload.provider_token or "").strip()
        or (str(token_entry.get("access_token") or "") if is_cached_fresh and token_entry else "")
    )
    if not access_token:
        db_row = SupabaseClient().get_calendar_integration(user_id=user.user_id)
        refresh_tok = str((db_row or {}).get("encrypted_refresh_token") or "").strip()
        if not refresh_tok and token_entry:
            refresh_tok = str(token_entry.get("refresh_token") or "").strip()
        if refresh_tok:
            access_token = refresh_calendar_access_token(refresh_tok)
            if access_token:
                _CALENDAR_TOKENS[user.user_id] = {
                    **(token_entry or {}),
                    "access_token": access_token,
                    "refresh_token": refresh_tok,
                    "expires_at_ts": time.time() + 3500,
                }
    if not access_token:
        return {
            "created": False,
            "status": "not_connected",
            "detail": "Google Calendar belum terhubung. Klik Hubungkan Google Calendar terlebih dahulu.",
        }
    return create_google_calendar_event(
        access_token=access_token,
        title=payload.title,
        time_wib=payload.time_wib,
        meal_note=payload.meal_note,
    )


@app.get("/api/admin/nutrition")
def admin_list_nutrition(
    q: str = Query(default="", max_length=120),
    limit: int = Query(default=30, ge=1, le=100),
    admin: AuthenticatedUser = Depends(require_admin),
) -> dict[str, Any]:
    items = SupabaseClient().search_nutrition_items(q, limit=limit)
    return {"count": len(items), "items": items}


@app.post("/api/admin/nutrition")
def admin_create_nutrition(
    payload: AdminNutritionItemPayload,
    admin: AuthenticatedUser = Depends(require_admin),
) -> dict[str, Any]:
    row = SupabaseClient().upsert_nutrition_item(payload.model_dump(), user_jwt=admin.jwt)
    if not row:
        raise HTTPException(status_code=403, detail="Gagal menyimpan item nutrisi (pastikan akun memiliki role admin).")
    return {"item": row}


@app.patch("/api/admin/nutrition/{item_id}")
def admin_update_nutrition(
    item_id: UUID,
    payload: AdminNutritionItemPayload,
    admin: AuthenticatedUser = Depends(require_admin),
) -> dict[str, Any]:
    row = SupabaseClient().upsert_nutrition_item(
        payload.model_dump(),
        item_id=str(item_id),
        user_jwt=admin.jwt,
    )
    if not row:
        raise HTTPException(status_code=403, detail="Gagal memperbarui item nutrisi.")
    return {"item": row}


@app.delete("/api/admin/nutrition/{item_id}")
def admin_delete_nutrition(
    item_id: UUID,
    admin: AuthenticatedUser = Depends(require_admin),
) -> dict[str, Any]:
    ok = SupabaseClient().delete_nutrition_item(str(item_id), user_jwt=admin.jwt)
    if not ok:
        raise HTTPException(status_code=403, detail="Gagal menghapus item nutrisi.")
    return {"deleted": True, "id": str(item_id)}


@app.get("/api/admin/audit")
def admin_audit(admin: AuthenticatedUser = Depends(require_admin)) -> dict[str, Any]:
    return {"events": get_audit_events()}


@app.get("/api/admin/ai-settings")
def admin_get_ai_settings(
    admin: AuthenticatedUser = Depends(require_admin),
) -> dict[str, Any]:
    check_rate_limit(f"admin-ai:{admin.user_id}", max_requests=20, window_s=60)
    return get_ai_settings_snapshot()


@app.put("/api/admin/ai-settings")
def admin_update_ai_settings(
    payload: AdminAiSettingsPayload,
    admin: AuthenticatedUser = Depends(require_admin),
) -> dict[str, Any]:
    check_rate_limit(f"admin-ai:{admin.user_id}", max_requests=20, window_s=60)
    try:
        return update_ai_settings(payload.model_dump(exclude_none=True))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/admin/ai-settings/test")
def admin_test_ai_settings(
    payload: AdminAiTestPayload,
    admin: AuthenticatedUser = Depends(require_admin),
) -> dict[str, Any]:
    check_rate_limit(f"admin-ai:{admin.user_id}", max_requests=20, window_s=60)
    saved = get_ai_settings_snapshot(include_raw_secrets=True)

    if payload.target == "fallback":
        saved_base_url = str(saved.get("fallback_base_url") or "").strip().rstrip("/")
        saved_model = str(saved.get("fallback_model") or "").strip()
        saved_key = str(saved.get("fallback_api_key") or "").strip()
    else:
        saved_base_url = str(saved.get("base_url") or "").strip().rstrip("/")
        saved_model = str(saved.get("model") or "").strip()
        saved_key = str(saved.get("api_key") or "").strip()

    base_url = (payload.base_url or saved_base_url).strip().rstrip("/")
    model = (payload.model or saved_model).strip()
    raw_key = (payload.api_key or "").strip()
    mode = (payload.provider_mode or str(saved.get("provider_mode") or "opencode")).strip().lower()

    if not base_url or not model:
        raise HTTPException(status_code=400, detail="Alamat server AI dan nama model wajib diisi.")

    parsed_target = urlparse(base_url)
    parsed_saved = urlparse(saved_base_url)
    if parsed_target.scheme not in ("http", "https") or not parsed_target.netloc:
        raise HTTPException(status_code=400, detail="Alamat server AI wajib diawali http:// atau https://.")

    same_origin = (
        bool(parsed_saved.netloc)
        and parsed_target.scheme.lower() == parsed_saved.scheme.lower()
        and parsed_target.netloc.lower() == parsed_saved.netloc.lower()
    )
    if not raw_key or raw_key.startswith("****"):
        if not same_origin:
            raise HTTPException(
                status_code=400,
                detail="Masukkan API Key baru saat menguji alamat server AI yang berbeda.",
            )
        api_key = saved_key
    else:
        api_key = raw_key

    if not api_key:
        raise HTTPException(status_code=400, detail="API Key wajib diisi sebelum tes koneksi.")

    if base_url.endswith("/chat/completions"):
        endpoint = base_url
    elif payload.target == "fallback" and not base_url.endswith("/v1"):
        endpoint = f"{base_url}/v1/chat/completions"
    else:
        endpoint = f"{base_url}/chat/completions"

    is_local = parsed_target.hostname in {"localhost", "127.0.0.1"}
    headers: dict[str, str] = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "User-Agent": "mbg-nutrition/1.0",
    }
    req_body: dict[str, Any] = {
        "model": model,
        "messages": [{"role": "user", "content": "ok"}],
        "max_tokens": 5,
    }
    if payload.target == "primary" and mode == "opencode":
        headers["x-opencode-session"] = str(saved.get("session_id") or "mbg-nutrition-session")
        req_body["reasoning_effort"] = "none"

    start = time.perf_counter()
    try:
        with httpx.Client(trust_env=not is_local, timeout=15.0) as client:
            resp = client.post(endpoint, headers=headers, json=req_body)
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"Gagal terhubung ke server AI: {exc}") from exc

    latency_ms = round((time.perf_counter() - start) * 1000)
    if resp.status_code >= 400:
        detail = ""
        try:
            err_body = resp.json()
            err_obj = err_body.get("error")
            detail = err_obj.get("message", "") if isinstance(err_obj, dict) else str(err_obj or "")
        except ValueError:
            detail = resp.text[:160]
        msg = f"Server AI menolak permintaan ({resp.status_code})"
        if detail:
            msg += f": {detail}"
        raise HTTPException(status_code=502, detail=msg)

    return {
        "ok": True,
        "target": payload.target,
        "latency_ms": latency_ms,
        "model": model,
        "message": f"Koneksi berhasil ({latency_ms} ms)",
    }
