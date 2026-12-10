"""FastAPI entrypoint exposing MBG Deterministic App API, LangGraph AI Agent, Webhooks, and MCP."""

from __future__ import annotations

import hmac
import json
import os
import re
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
from .tools import ALL_TOOLS, TOOLS_BY_NAME

_OTP_RE = re.compile(r"^(?:/link\s+)?(\d{6})$")
# shortcut: in-memory OAuth access token cache per user_id when SUPABASE_SERVICE_ROLE_KEY is unset
_CALENDAR_TOKENS: dict[str, dict[str, Any]] = {}

app = FastAPI(
    title="MBG Nutrition Backend",
    version="0.1.0",
    description="Deterministic Nutrition API, LangChain + LangGraph Orchestrator, Webhooks (OpenWA/Telegram), and MCP Server.",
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


class LinkCodeRequest(BaseModel):
    user_id: str = Field(..., min_length=1)
    channel: str = Field(..., pattern="^(openwa|telegram)$")


class McpCallRequest(BaseModel):
    name: str
    arguments: dict[str, Any] = Field(default_factory=dict)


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
    {"name", "target_kcal", "remaining_kcal", "remaining_protein_g", "allergies", "preferred_meal_time"}
)


def _resolve_ask_context(payload: AskRequest, user: AuthenticatedUser) -> dict[str, Any]:
    raw_ctx = payload.user_context if isinstance(payload.user_context, dict) else {}
    ctx: dict[str, Any] = {k: raw_ctx[k] for k in _SAFE_ASK_CONTEXT_KEYS if k in raw_ctx}
    ctx["user_id"] = user.user_id
    ctx["user_jwt"] = user.jwt
    db_memories = SupabaseClient().list_user_memories(
        user_id=user.user_id,
        user_jwt=user.jwt,
        limit=12,
    )
    ctx["memories"] = db_memories or []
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


@app.post("/ask")
def ask_assistant(
    payload: AskRequest,
    user: AuthenticatedUser = Depends(require_user),
) -> dict[str, Any]:
    check_rate_limit(f"ask:{user.user_id}", max_requests=30)
    ctx = _resolve_ask_context(payload, user)
    return run_nutrition_agent(
        payload.question,
        history=payload.history,
        user_context=ctx,
    )


@app.post("/ask/stream")
def ask_assistant_stream(
    payload: AskRequest,
    user: AuthenticatedUser = Depends(require_user),
) -> StreamingResponse:
    check_rate_limit(f"ask:{user.user_id}", max_requests=30)
    ctx = _resolve_ask_context(payload, user)

    def _generate():
        result = run_nutrition_agent(
            payload.question,
            history=payload.history,
            user_context=ctx,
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
        for i in range(0, len(answer), 28):
            yield _sse_event("token", {"chunk": answer[i : i + 28]})
        yield _sse_event("done", result)

    return StreamingResponse(_generate(), media_type="text/event-stream")


def _handle_channel_webhook(adapter: Any, payload: dict[str, Any]) -> dict[str, Any]:
    inbound = adapter.parse_webhook(payload)
    if not inbound:
        return {"ignored": True, "reason": "empty_or_non_text_message"}

    sb = SupabaseClient()
    otp_match = _OTP_RE.match(inbound.text.strip())
    if otp_match:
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
        except (ImageValidationError, LLMGatewayError) as exc:
            return {**adapter.format_reply(inbound.sender_id, f"Foto belum bisa diproses: {exc}"), "meta": {"type": "photo_error"}}

    linked_ctx = sb.resolve_channel_user(channel=inbound.channel, external_id=inbound.sender_id)
    ctx = {**linked_ctx, "channel": inbound.channel, "sender_id": inbound.sender_id}
    if linked_ctx.get("user_id"):
        mems = sb.list_user_memories(user_id=str(linked_ctx["user_id"]), limit=10, from_webhook=True)
        if mems:
            ctx["memories"] = mems

    result = run_nutrition_agent(inbound.text, user_context=ctx)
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
    state = issue_calendar_state(user.user_id)
    return {**build_calendar_auth_url(state=state), "state": state}


@app.post("/api/calendar/exchange")
def calendar_exchange(
    payload: CalendarExchangeRequest,
    user: AuthenticatedUser = Depends(require_user),
) -> dict[str, Any]:
    if not verify_and_consume_calendar_state(payload.state, user.user_id):
        raise HTTPException(status_code=400, detail="State OAuth tidak valid atau kedaluwarsa.")
    exchanged = exchange_calendar_code(payload.code)
    if not exchanged.get("ok"):
        return exchanged

    _CALENDAR_TOKENS[user.user_id] = exchanged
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
    token_entry = _CALENDAR_TOKENS.get(user.user_id)
    access_token = (payload.provider_token or "").strip() or str((token_entry or {}).get("access_token") or "")
    if not access_token:
        db_row = SupabaseClient().get_calendar_integration(user_id=user.user_id)
        refresh_tok = str((db_row or {}).get("encrypted_refresh_token") or "").strip()
        if refresh_tok:
            access_token = refresh_calendar_access_token(refresh_tok)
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


@app.post("/mcp")
def mcp_jsonrpc(
    payload: dict[str, Any],
    user: AuthenticatedUser = Depends(require_user),
) -> dict[str, Any]:
    """Minimal MCP JSON-RPC 2.0 handler supporting initialize, tools/list, and tools/call."""
    check_rate_limit(f"mcp:{user.user_id}", max_requests=40)
    req_id = payload.get("id")
    method = str(payload.get("method") or "")
    params = payload.get("params") or {}

    if method == "initialize":
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "protocolVersion": "2024-11-05",
                "serverInfo": {"name": "mbg-nutrition-mcp", "version": "0.1.0"},
                "capabilities": {"tools": {}},
            },
        }
    if method == "notifications/initialized":
        return {"jsonrpc": "2.0", "id": req_id, "result": {}}
    if method == "tools/list":
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "tools": [
                    {
                        "name": t.name,
                        "description": t.description,
                        "inputSchema": t.args_schema.model_json_schema() if t.args_schema else {"type": "object", "properties": {}},
                    }
                    for t in ALL_TOOLS
                ]
            },
        }
    if method == "tools/call":
        name = str(params.get("name") or "")
        arguments = params.get("arguments") or {}
        tool_fn = TOOLS_BY_NAME.get(name)
        if not tool_fn:
            return {"jsonrpc": "2.0", "id": req_id, "error": {"code": -32601, "message": f"Unknown tool: {name}"}}
        try:
            out = str(tool_fn.invoke(arguments))
        except Exception as exc:
            return {"jsonrpc": "2.0", "id": req_id, "error": {"code": -32602, "message": f"Invalid tool arguments: {exc}"}}
        return {"jsonrpc": "2.0", "id": req_id, "result": {"content": [{"type": "text", "text": out}]}}

    return {"jsonrpc": "2.0", "id": req_id, "error": {"code": -32601, "message": f"Method not found: {method}"}}


@app.get("/mcp/tools")
def mcp_list_tools(user: AuthenticatedUser = Depends(require_user)) -> dict[str, Any]:
    return {
        "protocol": "mcp-http-bridge",
        "tools": [
            {
                "name": t.name,
                "description": t.description,
                "args_schema": t.args_schema.model_json_schema() if t.args_schema else {},
            }
            for t in ALL_TOOLS
        ],
    }


@app.post("/mcp/call")
def mcp_call_tool(
    payload: McpCallRequest,
    user: AuthenticatedUser = Depends(require_user),
) -> dict[str, Any]:
    check_rate_limit(f"mcp:{user.user_id}", max_requests=40)
    tool_fn = TOOLS_BY_NAME.get(payload.name)
    if not tool_fn:
        raise HTTPException(status_code=404, detail=f"MCP tool '{payload.name}' not found")
    try:
        output = tool_fn.invoke(payload.arguments)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Gagal menjalankan tool '{payload.name}': {exc}") from exc
    return {"name": payload.name, "output": output}
