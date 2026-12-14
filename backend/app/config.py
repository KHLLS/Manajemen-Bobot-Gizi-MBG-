"""Environment loader and runtime configuration for MBG backend."""

from __future__ import annotations

import os
import re
from dataclasses import dataclass, field
from pathlib import Path

ROOT_ENV_FILE = Path(__file__).resolve().parents[2] / ".env"
DEFAULT_OPENCODE_BASE_URL = "https://opencode.ai/zen/go/v1"
DEFAULT_OPENCODE_MODEL = "deepseek-v4.1-flash"
DEFAULT_GUARDRAIL_MODEL = "jev-1.14"
DEFAULT_OPENCODE_SESSION = "mbg-nutrition-session"
DEFAULT_EMBEDDING_MODEL = "qwen3-embedding-0.6b"
DEFAULT_KENARI_FALLBACK_MODEL = "muse-ember-1-0"
DEFAULT_KENARI_GUARDRAIL_MODEL = "jev-1-14"

_INLINE_COMMENT = re.compile(r"\s+#")


def parse_env_text(text: str) -> dict[str, str]:
    """Parse KEY=VALUE lines while ignoring comments and blank rows."""
    parsed: dict[str, str] = {}
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        k = key.strip()
        if not k:
            continue
        cleaned = _INLINE_COMMENT.split(value.strip(), maxsplit=1)[0].strip()
        if len(cleaned) >= 2 and cleaned[0] == cleaned[-1] and cleaned[0] in {"'", '"'}:
            cleaned = cleaned[1:-1]
        parsed[k] = cleaned
    return parsed


def load_merged_env(env_file: Path = ROOT_ENV_FILE) -> dict[str, str]:
    """Merge root .env file with process environment without mutating os.environ."""
    values: dict[str, str] = {}
    if env_file.is_file():
        values.update(parse_env_text(env_file.read_text(encoding="utf-8")))
    for k, v in os.environ.items():
        values[k] = v
    return values


@dataclass(frozen=True)
class Settings:
    """Strongly-typed backend settings resolved from root .env and os.environ."""

    opencode_api_key: str = field(default="", repr=False)
    opencode_base_url: str = DEFAULT_OPENCODE_BASE_URL
    opencode_model: str = DEFAULT_OPENCODE_MODEL
    guardrail_model: str = DEFAULT_GUARDRAIL_MODEL
    opencode_session: str = DEFAULT_OPENCODE_SESSION
    kenari_api_key: str = field(default="", repr=False)
    kenari_base_url: str = ""
    embedding_model: str = DEFAULT_EMBEDDING_MODEL
    kenari_fallback_model: str = DEFAULT_KENARI_FALLBACK_MODEL
    kenari_guardrail_model: str = DEFAULT_KENARI_GUARDRAIL_MODEL
    supabase_url: str = ""
    supabase_anon_key: str = field(default="", repr=False)
    supabase_service_role_key: str = field(default="", repr=False)
    tavily_api_key: str = field(default="", repr=False)
    openwa_webhook_secret: str = field(default="", repr=False)
    telegram_bot_token: str = field(default="", repr=False)
    telegram_webhook_secret: str = field(default="", repr=False)
    google_calendar_client_id: str = ""
    google_calendar_client_secret: str = field(default="", repr=False)
    google_calendar_redirect_uri: str = "http://localhost:3000/app/jadwal"
    calendar_token_encryption_key: str = field(default="", repr=False)

    @property
    def supabase_rest_url(self) -> str:
        return f"{self.supabase_url.rstrip('/')}/rest/v1" if self.supabase_url else ""

    @property
    def opencode_chat_url(self) -> str:
        return f"{self.opencode_base_url.rstrip('/')}/chat/completions"

    @property
    def kenari_chat_url(self) -> str:
        base = self.kenari_base_url.rstrip("/")
        if not base:
            return ""
        if base.endswith("/chat/completions"):
            return base
        return f"{base}/chat/completions" if base.endswith("/v1") else f"{base}/v1/chat/completions"


def get_settings(env_file: Path = ROOT_ENV_FILE) -> Settings:
    """Load current Settings snapshot from disk and process environment."""
    vals = load_merged_env(env_file)
    return Settings(
        opencode_api_key=vals.get("OPENCODE_API_KEY", "").strip(),
        opencode_base_url=(vals.get("OPENCODE_BASE_URL", "").strip() or DEFAULT_OPENCODE_BASE_URL).rstrip("/"),
        opencode_model=vals.get("OPENCODE_MODEL", "").strip() or DEFAULT_OPENCODE_MODEL,
        guardrail_model=vals.get("GUARDRAIL_MODEL", "").strip() or DEFAULT_GUARDRAIL_MODEL,
        opencode_session=vals.get("OPENCODE_SESSION", "").strip() or DEFAULT_OPENCODE_SESSION,
        kenari_api_key=vals.get("KENARI_API_KEY", "").strip(),
        kenari_base_url=vals.get("KENARI_BASE_URL", "").strip().rstrip("/"),
        embedding_model=vals.get("KENARI_EMBEDDING_MODEL", "").strip() or DEFAULT_EMBEDDING_MODEL,
        kenari_fallback_model=(
            vals.get("KENARI_FALLBACK_MODEL", "").strip() or DEFAULT_KENARI_FALLBACK_MODEL
        ),
        kenari_guardrail_model=(
            vals.get("KENARI_GUARDRAIL_MODEL", "").strip() or DEFAULT_KENARI_GUARDRAIL_MODEL
        ),
        supabase_url=vals.get("SUPABASE_URL", "").strip().rstrip("/"),
        supabase_anon_key=vals.get("SUPABASE_ANON_KEY", "").strip(),
        supabase_service_role_key=vals.get("SUPABASE_SERVICE_ROLE_KEY", "").strip(),
        tavily_api_key=vals.get("TAVILY_API_KEY", "").strip(),
        openwa_webhook_secret=vals.get("OPENWA_WEBHOOK_SECRET", "").strip(),
        telegram_bot_token=vals.get("TELEGRAM_BOT_TOKEN", "").strip(),
        telegram_webhook_secret=vals.get("TELEGRAM_WEBHOOK_SECRET", "").strip(),
        google_calendar_client_id=vals.get("GOOGLE_CALENDAR_CLIENT_ID", "").strip(),
        google_calendar_client_secret=vals.get("GOOGLE_CALENDAR_CLIENT_SECRET", "").strip(),
        google_calendar_redirect_uri=(
            vals.get("GOOGLE_CALENDAR_REDIRECT_URI", "").strip()
            or "http://localhost:3000/app/jadwal"
        ),
        calendar_token_encryption_key=vals.get("CALENDAR_TOKEN_ENCRYPTION_KEY", "").strip(),
    )
