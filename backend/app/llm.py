"""OpenCode Go chat completion client for MBG (`deepseek-v4.1-flash` and `jev-1.14`)."""

from __future__ import annotations

from typing import Any, Callable

import httpx

from .config import Settings, get_settings

USER_AGENT = "mbg-nutrition/1.0"
SESSION_HEADER = "x-opencode-session"
CHAT_TIMEOUT_SECONDS = 90.0


class LLMGatewayError(RuntimeError):
    """Raised when the upstream OpenCode Go completion request fails."""


TransportFn = Callable[[str, dict[str, Any], dict[str, str], float], dict[str, Any]]


def _default_post_json(
    url: str,
    payload: dict[str, Any],
    headers: dict[str, str],
    timeout: float,
) -> dict[str, Any]:
    try:
        with httpx.Client(timeout=timeout) as client:
            resp = client.post(url, json=payload, headers=headers)
            resp.raise_for_status()
            data = resp.json()
    except httpx.HTTPError as exc:
        raise LLMGatewayError(f"Upstream OpenCode request failed: {exc}") from exc
    if not isinstance(data, dict):
        raise LLMGatewayError("Unexpected non-object JSON payload from LLM gateway")
    return data


def has_llm_provider(settings: Settings | None = None) -> bool:
    """Return True when either primary OpenCode Go or fallback Kenari chat is configured."""
    cfg = settings or get_settings()
    return bool(cfg.opencode_api_key or (cfg.kenari_api_key and cfg.kenari_chat_url))


def _extract_choice_message(data: dict[str, Any]) -> dict[str, Any]:
    try:
        message = data["choices"][0]["message"]
    except (KeyError, IndexError, TypeError) as exc:
        raise LLMGatewayError("Format choices[0].message tidak valid dari gateway.") from exc
    if not isinstance(message, dict):
        raise LLMGatewayError("Respons message bukan dictionary.")
    return message


def chat_completion(
    messages: list[dict[str, Any]],
    *,
    tools: list[dict[str, Any]] | None = None,
    model: str | None = None,
    temperature: float = 0.2,
    max_tokens: int = 1200,
    settings: Settings | None = None,
    transport: TransportFn | None = None,
) -> dict[str, Any]:
    """Send chat messages to OpenCode Go (primary) with automatic fallback to Kenari."""
    cfg = settings or get_settings()
    has_kenari = bool(cfg.kenari_api_key and cfg.kenari_chat_url)
    if not cfg.opencode_api_key and not has_kenari:
        raise LLMGatewayError("OPENCODE_API_KEY maupun KENARI_API_KEY belum tersedia di .env atau environment.")

    post = transport or _default_post_json
    target_model = model or cfg.opencode_model
    primary_error: LLMGatewayError | None = None

    if cfg.opencode_api_key:
        payload: dict[str, Any] = {
            "model": target_model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        if cfg.llm_provider_mode == "opencode":
            payload["reasoning_effort"] = "none"
        if tools:
            payload["tools"] = tools

        headers = {
            "Authorization": f"Bearer {cfg.opencode_api_key}",
            "Content-Type": "application/json",
            "User-Agent": USER_AGENT,
        }
        if cfg.llm_provider_mode == "opencode":
            headers[SESSION_HEADER] = cfg.opencode_session
        try:
            data = post(cfg.opencode_chat_url, payload, headers, CHAT_TIMEOUT_SECONDS)
            return _extract_choice_message(data)
        except LLMGatewayError as exc:
            primary_error = exc
            if not has_kenari:
                raise

    if has_kenari:
        fallback_model = (
            cfg.kenari_guardrail_model
            if target_model == cfg.guardrail_model
            else cfg.kenari_fallback_model
        )
        fb_payload: dict[str, Any] = {
            "model": fallback_model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        if tools:
            fb_payload["tools"] = tools

        fb_headers = {
            "Authorization": f"Bearer {cfg.kenari_api_key}",
            "Content-Type": "application/json",
            "User-Agent": USER_AGENT,
        }
        data = post(cfg.kenari_chat_url, fb_payload, fb_headers, CHAT_TIMEOUT_SECONDS)
        return _extract_choice_message(data)

    raise primary_error or LLMGatewayError("Tidak ada penyedia LLM yang tersedia.")


def embed_text(text: str, *, settings: Settings | None = None) -> list[float] | None:
    """Request a vector embedding from Kenari; returns None when unconfigured or unreachable."""
    cfg = settings or get_settings()
    cleaned = text.strip()
    if not cleaned or not cfg.kenari_api_key or not cfg.kenari_base_url:
        return None

    base = cfg.kenari_base_url.rstrip("/")
    url = base if base.endswith("/embeddings") else (f"{base}/embeddings" if base.endswith("/v1") else f"{base}/v1/embeddings")
    headers = {
        "Authorization": f"Bearer {cfg.kenari_api_key}",
        "Content-Type": "application/json",
    }
    try:
        with httpx.Client(timeout=10.0) as client:
            resp = client.post(url, json={"model": cfg.embedding_model, "input": cleaned}, headers=headers)
        if resp.status_code >= 400:
            return None
        vec = resp.json()["data"][0]["embedding"]
        return [float(x) for x in vec] if isinstance(vec, list) else None
    except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError):
        return None
