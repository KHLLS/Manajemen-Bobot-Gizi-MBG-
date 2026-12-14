"""FastAPI entrypoint exposing MBG Deterministic App API, LangGraph AI Agent, and Webhooks."""

from __future__ import annotations

import hmac
import json
import os
import re
import time
from typing import Any
from uuid import UUID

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
from .config import get_settings
from .food_analyzer import ImageValidationError, analyze_food_photo, analyze_food_text
from .llm import LLMGatewayError
from .nutrition import calculate_nutrition_targets, generate_diet_recommendation
from .supabase_client import SupabaseClient
from .tools import ALL_TOOLS

_OTP_RE = re.compile(r"^(?:/(?:link|start)\s+)?(\d{6})$")
# shortcut: in-memory OAuth access token cache per user_id when SUPABASE_SERVICE_ROLE_KEY is unset
_CALENDAR_TOKENS: dict[str, dict[str, Any]] = {}

app = FastAPI(
    title="MBG Nutrition Backend",
    version="0.1.0",
    description="Deterministic Nutrition API, LangChain + LangGraph Orchestrator, and Webhooks (OpenWA/Telegram).",
)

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
    question: str = Field(..., min_length=1, max_length=2000)
    history: list[dict[str, Any]] = Field(default_factory=list)
    user_context: dict[str, Any] = Field(default_factory=dict)
    session_start_iso: str | None = Field(default=None, max_length=40)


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
    cfg = get_settings()
    return {
        "status": "ok",
        "service": "mbg-backend",
        "model": cfg.opencode_model,
        "guardrail_model": cfg.guardrail_model,
        "opencode_configured": bool(cfg.opencode_api_key),
        "supabase_configured": SupabaseClient(cfg).configured,
        "tavily_configured": bool(cfg.tavily_api_key),
        "tools": [t.name for t in ALL_TOOLS],
    }


@app.post("/api/nutrition/calculate")
def calculate_nutrition(payload: CalculateNutritionRequest) -> dict[str, Any]:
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


@app.post("/ask")
def ask_assistant(
    payload: AskRequest,
    user: AuthenticatedUser = Depends(require_user),
) -> dict[str, Any]:
    check_rate_limit(f"ask:{user.user_id}", max_requests=30)
    ctx = _resolve_ask_context(payload, user)
    history = ctx.pop("_resolved_history", payload.history)
    result = run_nutrition_agent(
        payload.question,
        history=history,
        user_context=ctx,
    )
    if result.get("gate_allowed", True) and result.get("answer"):
        sb = SupabaseClient()
        sb.save_chat_message(
            user_id=user.user_id,
            role="user",
            content=payload.question,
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
    import time

    check_rate_limit(f"ask:{user.user_id}", max_requests=30)
    ctx = _resolve_ask_context(payload, user)
    history = ctx.pop("_resolved_history", payload.history)

    def _generate():
        event_q: queue.Queue[tuple[str, Any]] = queue.Queue()
        event_q.put(("status", {"stage": "processing", "tool": None}))

        def _worker() -> None:
            try:
                kwargs: dict[str, Any] = {
                    "history": history,
                    "user_context": ctx,
                }
                if "on_progress" in inspect.signature(run_nutrition_agent).parameters:
                    kwargs["on_progress"] = lambda stage, tool: event_q.put(
                        ("status", {"stage": stage, "tool": tool})
                    )
                res = run_nutrition_agent(payload.question, **kwargs)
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
                content=payload.question,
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

    if inbound.image_base64:
        try:
            analyzed = analyze_food_photo(inbound.image_base64, inbound.mime_type or "image/jpeg")
            if analyzed.get("is_food"):
                reply = (
                    f"{analyzed['food_name']} ({analyzed['grams']} g) diperkirakan mengandung "
                    f"{analyzed['calories_kcal']} kkal, protein {analyzed['protein_g']} g, "
                    f"karbohidrat {analyzed['carbs_g']} g, lemak {analyzed['fat_g']} g."
                )
            else:
                reply = str(analyzed.get("reason") or "Foto tidak terdeteksi berisi makanan.")
            return {**adapter.format_reply(inbound.sender_id, reply), "meta": {"type": "photo_analysis", **analyzed}}
        except ImageValidationError as exc:
            return {**adapter.format_reply(inbound.sender_id, f"Foto belum bisa diproses: {exc}"), "meta": {"type": "photo_error"}}
        except LLMGatewayError:
            return {**adapter.format_reply(inbound.sender_id, "Layanan analisis foto sedang sibuk. Coba lagi sebentar."), "meta": {"type": "photo_error"}}

    linked_ctx = sb.resolve_channel_user(channel=inbound.channel, external_id=inbound.sender_id)
    ctx = {**linked_ctx, "channel": inbound.channel, "sender_id": inbound.sender_id}
    channel_history: list[dict[str, str]] = []
    if linked_ctx.get("user_id"):
        uid = str(linked_ctx["user_id"])
        mems = sb.list_user_memories(user_id=uid, limit=25, from_webhook=True)
        eps = sb.search_user_episodes(user_id=uid, query=inbound.text, limit=4, from_webhook=True, existing_memories=mems)
        channel_history = sb.list_chat_messages(user_id=uid, channel=inbound.channel, limit=12, from_webhook=True)
        if mems:
            ctx["memories"] = mems
            ctx["_existing_memories"] = mems
        if eps:
            ctx["episodes"] = eps
        src_id = sb.save_chat_message(
            user_id=uid,
            role="user",
            content=inbound.text,
            channel=inbound.channel,
            from_webhook=True,
        )
        if src_id:
            ctx["source_message_id"] = src_id

    result = run_nutrition_agent(inbound.text, history=channel_history, user_context=ctx)
    if linked_ctx.get("user_id") and result.get("answer"):
        sb.save_chat_message(
            user_id=str(linked_ctx["user_id"]),
            role="assistant",
            content=str(result["answer"]),
            channel=inbound.channel,
            from_webhook=True,
        )
    return {
        **adapter.format_reply(inbound.sender_id, result["answer"]),
        "meta": {
            "route_tier": result["route_tier"],
            "tools_used": result["tools_used"],
            "linked_user": bool(linked_ctx.get("user_id")),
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
