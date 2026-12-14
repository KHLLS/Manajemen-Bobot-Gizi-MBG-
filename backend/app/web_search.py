"""Tavily web search client for nutrition lookup beyond local TKPI/USDA catalogs."""

from __future__ import annotations

from typing import Any, Callable

import httpx

from .config import Settings, get_settings

TAVILY_SEARCH_URL = "https://api.tavily.com/search"
_NUTRITION_TERMS = ("kalori", "gizi", "nutrition", "kcal", "kkal")
CREDIBLE_NUTRITION_DOMAINS: tuple[str, ...] = (
    "fatsecret.co.id",
    "fatsecret.com",
    "nilaigizi.com",
    "panganku.org",
    "fdc.nal.usda.gov",
    "world.openfoodfacts.org",
    "nutritionix.com",
    "calorieking.com",
)

SearchTransportFn = Callable[[str, dict[str, Any], float], dict[str, Any]]


def _default_post(url: str, payload: dict[str, Any], timeout: float) -> dict[str, Any]:
    with httpx.Client(timeout=timeout) as client:
        resp = client.post(url, json=payload)
        resp.raise_for_status()
        data = resp.json()
    if not isinstance(data, dict):
        raise ValueError("Invalid Tavily response format")
    return data


def _clean_text(raw: Any, max_len: int) -> str:
    return (
        str(raw or "")
        .replace("\u2014", "-")
        .replace("<", "(")
        .replace(">", ")")
        .strip()[:max_len]
    )


def search_nutrition_web(
    query: str,
    *,
    max_results: int = 3,
    settings: Settings | None = None,
    transport: SearchTransportFn | None = None,
) -> dict[str, Any]:
    """Query Tavily Search API for factual food nutrition data per 100g or per serving."""
    cleaned = query.strip()[:200]
    cfg = settings or get_settings()
    if not cleaned or not cfg.tavily_api_key:
        return {"configured": False, "query": cleaned, "answer": "", "results": []}

    lower = cleaned.lower()
    enriched_query = (
        cleaned
        if any(term in lower for term in _NUTRITION_TERMS)
        else f"{cleaned} informasi nilai gizi kalori protein karbohidrat lemak per 100g"
    )
    payload = {
        "api_key": cfg.tavily_api_key,
        "query": enriched_query,
        "search_depth": "basic",
        "max_results": max(1, min(5, int(max_results))),
        "include_answer": True,
        "include_domains": list(CREDIBLE_NUTRITION_DOMAINS),
    }
    post = transport or _default_post
    try:
        data = post(TAVILY_SEARCH_URL, payload, 10.0)
    except (httpx.HTTPError, ValueError):
        return {
            "configured": True,
            "error": "web_search_unavailable",
            "query": cleaned,
            "answer": "",
            "results": [],
        }

    raw_results = data.get("results") or []
    results = [
        {
            "title": _clean_text(r.get("title"), 120),
            "url": _clean_text(r.get("url"), 240),
            "content": _clean_text(r.get("content"), 360),
        }
        for r in raw_results[:5]
        if isinstance(r, dict)
    ]
    return {
        "configured": True,
        "query": cleaned,
        "answer": _clean_text(data.get("answer"), 600),
        "results": results,
    }


def format_web_nutrition_snippet(result: dict[str, Any], max_chars: int = 1100) -> str:
    """Format Tavily search output into compact plain-text context for LLM grounding."""
    if not isinstance(result, dict):
        return ""
    parts: list[str] = []
    answer = _clean_text(result.get("answer"), 400)
    if answer:
        parts.append(f"Ringkasan: {answer}")
    for item in (result.get("results") or [])[:3]:
        if not isinstance(item, dict):
            continue
        title = _clean_text(item.get("title"), 90)
        content = _clean_text(item.get("content"), 240)
        if content:
            parts.append(f"- {title}: {content}" if title else f"- {content}")
    combined = "\n".join(parts)
    return combined[:max_chars]
