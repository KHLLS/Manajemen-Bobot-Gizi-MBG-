"""Google Calendar incremental OAuth2 helper and event creator."""

from __future__ import annotations

import datetime as dt
import hmac
import secrets
import time
from typing import Any
from urllib.parse import urlencode

import httpx

from .config import Settings, get_settings

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_CALENDAR_EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events"
CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events"
_CALENDAR_STATE_TTL_SECONDS = 600
_CALENDAR_OAUTH_STATES: dict[str, tuple[str, float]] = {}


def _prune_calendar_states(now: float) -> None:
    expired = [key for key, (_, exp) in _CALENDAR_OAUTH_STATES.items() if exp <= now]
    for key in expired:
        _CALENDAR_OAUTH_STATES.pop(key, None)


def issue_calendar_state(user_id: str) -> str:
    """Issue a single-use CSRF state token bound to user_id with 10-minute TTL."""
    now = time.monotonic()
    _prune_calendar_states(now)
    state = secrets.token_urlsafe(32)
    _CALENDAR_OAUTH_STATES[state] = (user_id, now + _CALENDAR_STATE_TTL_SECONDS)
    return state


def verify_and_consume_calendar_state(state: str, user_id: str) -> bool:
    """Verify state token matches user_id within TTL and consume it on match."""
    cleaned = state.strip()
    if not cleaned or not user_id:
        return False
    now = time.monotonic()
    _prune_calendar_states(now)
    entry = _CALENDAR_OAUTH_STATES.get(cleaned)
    if not entry:
        return False
    bound_user, expires_at = entry
    if expires_at <= now or not hmac.compare_digest(bound_user, user_id):
        return False
    _CALENDAR_OAUTH_STATES.pop(cleaned, None)
    return True


def refresh_calendar_access_token(refresh_token: str, settings: Settings | None = None) -> str:
    """Exchange a stored Google refresh token for a short-lived access token."""
    cfg = settings or get_settings()
    cleaned = refresh_token.strip()
    if not cleaned or not cfg.google_calendar_client_id or not cfg.google_calendar_client_secret:
        return ""
    payload = {
        "refresh_token": cleaned,
        "client_id": cfg.google_calendar_client_id,
        "client_secret": cfg.google_calendar_client_secret,
        "grant_type": "refresh_token",
    }
    try:
        with httpx.Client(timeout=12.0) as client:
            resp = client.post(GOOGLE_TOKEN_URL, data=payload)
        if resp.status_code >= 400:
            return ""
        data = resp.json()
        return str(data.get("access_token") or "").strip()
    except (httpx.HTTPError, ValueError):
        return ""


def build_calendar_auth_url(state: str = "", settings: Settings | None = None) -> dict[str, Any]:
    """Build incremental Google OAuth2 URL requesting calendar.events scope."""
    cfg = settings or get_settings()
    if not cfg.google_calendar_client_id:
        return {
            "configured": False,
            "auth_url": "",
            "detail": "GOOGLE_CALENDAR_CLIENT_ID belum disetel.",
        }

    params = {
        "client_id": cfg.google_calendar_client_id,
        "redirect_uri": cfg.google_calendar_redirect_uri,
        "response_type": "code",
        "scope": CALENDAR_SCOPE,
        "access_type": "offline",
        "prompt": "consent",
        "include_granted_scopes": "true",
    }
    if state.strip():
        params["state"] = state.strip()
    return {
        "configured": True,
        "auth_url": f"{GOOGLE_AUTH_URL}?{urlencode(params)}",
        "redirect_uri": cfg.google_calendar_redirect_uri,
    }


def exchange_calendar_code(code: str, settings: Settings | None = None) -> dict[str, Any]:
    """Exchange Google OAuth authorization code for calendar tokens."""
    cfg = settings or get_settings()
    if not cfg.google_calendar_client_id or not cfg.google_calendar_client_secret:
        return {
            "ok": False,
            "status": "not_configured",
            "detail": "GOOGLE_CALENDAR_CLIENT_SECRET belum dikonfigurasi di .env.",
        }

    payload = {
        "code": code.strip(),
        "client_id": cfg.google_calendar_client_id,
        "client_secret": cfg.google_calendar_client_secret,
        "redirect_uri": cfg.google_calendar_redirect_uri,
        "grant_type": "authorization_code",
    }
    try:
        with httpx.Client(timeout=12.0) as client:
            resp = client.post(GOOGLE_TOKEN_URL, data=payload)
        data = resp.json()
        if resp.status_code >= 400:
            return {"ok": False, "status": "oauth_error", "detail": data.get("error_description") or data.get("error") or "OAuth exchange failed"}
        expires_in = int(data.get("expires_in", 3600))
        expires_at = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(seconds=expires_in)).isoformat()
        return {
            "ok": True,
            "access_token": data.get("access_token", ""),
            "refresh_token": data.get("refresh_token"),
            "expires_at": expires_at,
        }
    except (httpx.HTTPError, ValueError) as exc:
        return {"ok": False, "status": "network_error", "detail": str(exc)}


def create_google_calendar_event(
    *,
    access_token: str,
    title: str,
    time_wib: str,
    meal_note: str = "",
) -> dict[str, Any]:
    """Create a recurring daily meal reminder event on the user's primary Google Calendar."""
    if not access_token:
        return {"created": False, "status": "missing_token"}

    hour, minute = (int(x) for x in time_wib.split(":", 1))
    wib = dt.timezone(dt.timedelta(hours=7))
    now = dt.datetime.now(wib)
    start_wib = now.replace(hour=hour, minute=minute, second=0, microsecond=0)
    if start_wib < now:
        start_wib = start_wib + dt.timedelta(days=1)
    end_wib = start_wib + dt.timedelta(minutes=30)

    body = {
        "summary": title.strip() or "Pengingat Makan MBG",
        "description": meal_note.strip() or "Pengingat jadwal makan dari Asisten MBG.",
        "start": {"dateTime": start_wib.isoformat(), "timeZone": "Asia/Jakarta"},
        "end": {"dateTime": end_wib.isoformat(), "timeZone": "Asia/Jakarta"},
        "recurrence": ["RRULE:FREQ=DAILY"],
    }
    headers = {"Authorization": f"Bearer {access_token}", "Content-Type": "application/json"}
    try:
        with httpx.Client(timeout=12.0) as client:
            resp = client.post(GOOGLE_CALENDAR_EVENTS_URL, json=body, headers=headers)
        if resp.status_code >= 400:
            return {"created": False, "status": f"http_{resp.status_code}", "detail": resp.text[:200]}
        ev = resp.json()
        return {"created": True, "event_id": ev.get("id"), "html_link": ev.get("htmlLink")}
    except httpx.HTTPError as exc:
        return {"created": False, "status": "network_error", "detail": str(exc)}
