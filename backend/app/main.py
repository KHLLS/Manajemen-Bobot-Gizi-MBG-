"""FastAPI entrypoint exposing MBG Deterministic App API, LangGraph AI Agent, Webhooks, and MCP."""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .adapters import OpenWAAdapter, TelegramAdapter
from .agent import run_nutrition_agent
from .config import get_settings
from .food_analyzer import ImageValidationError, analyze_food_photo, analyze_food_text
from .llm import LLMGatewayError
from .nutrition import calculate_nutrition_targets, generate_diet_recommendation
from .supabase_client import SupabaseClient
from .tools import ALL_TOOLS, TOOLS_BY_NAME

app = FastAPI(
    title="MBG Nutrition Backend",
    version="0.1.0",
    description="Deterministic Nutrition API, LangChain + LangGraph Orchestrator, Webhooks (OpenWA/Telegram), and MCP Server.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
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
    items = SupabaseClient().search_nutrition_items(q, limit=limit)
    return {"query": q, "count": len(items), "items": items}


@app.post("/api/nutrition/analyze-text")
def analyze_custom_food_text(payload: AnalyzeFoodTextRequest) -> dict[str, Any]:
    return analyze_food_text(
        food_name=payload.food_name,
        weight_grams=payload.weight_grams,
    )


@app.post("/api/nutrition/analyze-photo")
def analyze_custom_food_photo(payload: AnalyzeFoodPhotoRequest) -> dict[str, Any]:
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
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    jwt = None
    if authorization and authorization.lower().startswith("bearer "):
        jwt = authorization.split(" ", 1)[1].strip()
    return SupabaseClient().create_channel_link_code(
        user_id=payload.user_id,
        channel=payload.channel,
        user_jwt=jwt,
    )


@app.post("/ask")
def ask_assistant(
    payload: AskRequest,
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    jwt = None
    if authorization and authorization.lower().startswith("bearer "):
        jwt = authorization.split(" ", 1)[1].strip()

    ctx = dict(payload.user_context)
    if jwt:
        ctx["user_jwt"] = jwt

    user_id = str(ctx.get("user_id") or "").strip()
    if user_id:
        db_memories = SupabaseClient().list_user_memories(user_id=user_id, user_jwt=jwt, limit=12)
        if db_memories:
            ctx["memories"] = db_memories

    return run_nutrition_agent(
        payload.question,
        user_context=ctx,
    )


@app.post("/webhook/openwa")
def openwa_webhook(
    payload: dict[str, Any],
    x_openwa_secret: str | None = Header(default=None),
) -> dict[str, Any]:
    cfg = get_settings()
    if cfg.openwa_webhook_secret and x_openwa_secret != cfg.openwa_webhook_secret:
        raise HTTPException(status_code=401, detail="Invalid OpenWA webhook secret")

    adapter = OpenWAAdapter()
    inbound = adapter.parse_webhook(payload)
    if not inbound:
        return {"ignored": True, "reason": "empty_or_non_text_message"}

    result = run_nutrition_agent(
        inbound.text,
        user_context={"channel": "openwa", "sender_id": inbound.sender_id},
    )
    return {
        **adapter.format_reply(inbound.sender_id, result["answer"]),
        "meta": {
            "route_tier": result["route_tier"],
            "tools_used": result["tools_used"],
        },
    }


@app.post("/webhook/telegram")
def telegram_webhook(payload: dict[str, Any]) -> dict[str, Any]:
    adapter = TelegramAdapter()
    inbound = adapter.parse_webhook(payload)
    if not inbound:
        return {"ignored": True, "reason": "empty_or_non_text_message"}

    result = run_nutrition_agent(
        inbound.text,
        user_context={"channel": "telegram", "sender_id": inbound.sender_id},
    )
    return {
        **adapter.format_reply(inbound.sender_id, result["answer"]),
        "meta": {
            "route_tier": result["route_tier"],
            "tools_used": result["tools_used"],
        },
    }


@app.get("/mcp/tools")
def mcp_list_tools() -> dict[str, Any]:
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
def mcp_call_tool(payload: McpCallRequest) -> dict[str, Any]:
    tool_fn = TOOLS_BY_NAME.get(payload.name)
    if not tool_fn:
        raise HTTPException(status_code=404, detail=f"MCP tool '{payload.name}' not found")
    output = tool_fn.invoke(payload.arguments)
    return {"name": payload.name, "output": output}
