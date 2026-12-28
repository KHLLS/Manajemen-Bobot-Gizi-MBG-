"""Environment loader and runtime configuration for MBG backend."""

from __future__ import annotations

import base64
import hashlib
import hmac
import os
import re
import secrets
import threading
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx

ROOT_ENV_FILE = Path(__file__).resolve().parents[2] / ".env"
DEFAULT_OPENCODE_BASE_URL = "https://opencode.ai/zen/go/v1"
DEFAULT_OPENCODE_MODEL = "glm-5.3-flash"
DEFAULT_GUARDRAIL_MODEL = "jev-1.14"
DEFAULT_OPENCODE_SESSION = "mbg-nutrition-session"
DEFAULT_EMBEDDING_MODEL = "qwen3-embedding-0.6b"
DEFAULT_KENARI_FALLBACK_MODEL = "muse-ember-1-0"
DEFAULT_KENARI_GUARDRAIL_MODEL = "jev-1-14"
VALID_PROVIDER_MODES = ("opencode", "direct", "9router")

_INLINE_COMMENT = re.compile(r"\s+#")
_RUNTIME_LOCK = threading.Lock()
_RUNTIME_AI_OVERRIDES: dict[str, str] = {}
_SUPABASE_HYDRATED = False
_LAST_STORAGE_MODE: str = "local_env"

_SENSITIVE_AI_KEYS = frozenset({"OPENCODE_API_KEY", "KENARI_API_KEY", "TAVILY_API_KEY"})
_MANAGED_AI_KEYS = (
    "LLM_PROVIDER_MODE",
    "OPENCODE_BASE_URL",
    "OPENCODE_MODEL",
    "GUARDRAIL_MODEL",
    "OPENCODE_SESSION",
    "OPENCODE_API_KEY",
    "KENARI_BASE_URL",
    "KENARI_FALLBACK_MODEL",
    "KENARI_GUARDRAIL_MODEL",
    "KENARI_EMBEDDING_MODEL",
    "KENARI_API_KEY",
    "TAVILY_API_KEY",
)


def mask_secret(value: str | None) -> str:
    """Mask an API key or token so the full secret is never returned to the UI."""
    cleaned = (value or "").strip()
    if not cleaned:
        return ""
    if len(cleaned) < 8:
        return "****"
    return f"****{cleaned[-4:]}"


def _encrypt_secret(raw: str, secret_key: str) -> str:
    cleaned = raw.strip()
    if not cleaned or not secret_key:
        return cleaned
    nonce = secrets.token_bytes(16)
    key_bytes = hashlib.sha256(secret_key.encode("utf-8")).digest()
    plain = cleaned.encode("utf-8")
    stream = bytearray()
    counter = 0
    while len(stream) < len(plain):
        stream.extend(hmac.new(key_bytes, nonce + counter.to_bytes(4, "big"), hashlib.sha256).digest())
        counter += 1
    cipher = bytes(a ^ b for a, b in zip(plain, stream))
    mac = hmac.new(key_bytes, b"enc1:" + nonce + cipher, hashlib.sha256).digest()[:16]
    return "enc1:" + base64.urlsafe_b64encode(nonce + mac + cipher).decode("ascii")


def _decrypt_secret(stored: str, secret_key: str) -> str:
    cleaned = stored.strip()
    if not cleaned.startswith("enc1:") or not secret_key:
        return cleaned
    try:
        blob = base64.urlsafe_b64decode(cleaned[5:].encode("ascii"))
        if len(blob) < 33:
            return ""
        nonce, mac, cipher = blob[:16], blob[16:32], blob[32:]
        key_bytes = hashlib.sha256(secret_key.encode("utf-8")).digest()
        expected = hmac.new(key_bytes, b"enc1:" + nonce + cipher, hashlib.sha256).digest()[:16]
        if not hmac.compare_digest(mac, expected):
            return ""
        stream = bytearray()
        counter = 0
        while len(stream) < len(cipher):
            stream.extend(hmac.new(key_bytes, nonce + counter.to_bytes(4, "big"), hashlib.sha256).digest())
            counter += 1
        return bytes(a ^ b for a, b in zip(cipher, stream)).decode("utf-8")
    except (ValueError, UnicodeDecodeError):
        return ""


def _validate_http_url(url: str, label: str) -> str:
    cleaned = url.strip().rstrip("/")
    if not cleaned:
        return ""
    parsed = urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError(f"{label} wajib diawali http:// atau https://.")
    return cleaned


def write_env_updates(updates: dict[str, str], env_file: Path = ROOT_ENV_FILE) -> bool:
    """Update specific keys in .env while preserving comments and unrelated lines."""
    try:
        env_file.parent.mkdir(parents=True, exist_ok=True)
        existing_lines = (
            env_file.read_text(encoding="utf-8").splitlines() if env_file.is_file() else []
        )
        remaining = {
            k: str(v).replace("\r", " ").replace("\n", " ").strip()
            for k, v in updates.items()
        }
        new_lines: list[str] = []

        for line in existing_lines:
            stripped = line.strip()
            if stripped and not stripped.startswith("#") and "=" in stripped:
                key = stripped.split("=", 1)[0].strip()
                if key in remaining:
                    new_lines.append(f"{key}={remaining.pop(key)}")
                    continue
            new_lines.append(line)

        if remaining:
            if new_lines and new_lines[-1] != "":
                new_lines.append("")
            for key, value in remaining.items():
                new_lines.append(f"{key}={value}")

        env_file.write_text("\n".join(new_lines) + "\n", encoding="utf-8")
        return True
    except OSError:
        return False


def _supabase_runtime_config(env_file: Path = ROOT_ENV_FILE) -> tuple[str, str, str]:
    base_vals = load_merged_env(env_file, include_runtime=False)
    url = base_vals.get("SUPABASE_URL", "").strip().rstrip("/")
    service_key = base_vals.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    enc_key = (
        base_vals.get("CALENDAR_TOKEN_ENCRYPTION_KEY", "").strip() or service_key
    )
    return url, service_key, enc_key


def _hydrate_from_supabase_once(env_file: Path = ROOT_ENV_FILE) -> None:
    global _SUPABASE_HYDRATED, _LAST_STORAGE_MODE
    with _RUNTIME_LOCK:
        if _SUPABASE_HYDRATED:
            return
        _SUPABASE_HYDRATED = True

    sb_url, service_key, enc_key = _supabase_runtime_config(env_file)
    if not sb_url or not service_key:
        return

    try:
        with httpx.Client(timeout=5.0) as client:
            resp = client.get(
                f"{sb_url}/rest/v1/app_runtime_settings",
                headers={
                    "apikey": service_key,
                    "Authorization": f"Bearer {service_key}",
                },
                params={"select": "key,value"},
            )
        if resp.status_code >= 400:
            return
        rows = resp.json()
        if not isinstance(rows, list):
            return
        loaded: dict[str, str] = {}
        for row in rows:
            if not isinstance(row, dict):
                continue
            k = str(row.get("key") or "").strip()
            v = str(row.get("value") or "").strip()
            if k not in _MANAGED_AI_KEYS:
                continue
            if k in _SENSITIVE_AI_KEYS and v.startswith("enc1:"):
                v = _decrypt_secret(v, enc_key)
            if v or k == "KENARI_BASE_URL":
                loaded[k] = v
        if loaded:
            with _RUNTIME_LOCK:
                for k, v in loaded.items():
                    _RUNTIME_AI_OVERRIDES.setdefault(k, v)
                _LAST_STORAGE_MODE = "supabase"
    except (httpx.HTTPError, ValueError, TypeError):
        return


def _save_to_supabase(updates: dict[str, str], env_file: Path = ROOT_ENV_FILE) -> bool:
    sb_url, service_key, enc_key = _supabase_runtime_config(env_file)
    if not sb_url or not service_key or not updates:
        return False

    rows = []
    for k, v in updates.items():
        stored = _encrypt_secret(v, enc_key) if (k in _SENSITIVE_AI_KEYS and v) else v
        rows.append({"key": k, "value": stored})

    try:
        with httpx.Client(timeout=6.0) as client:
            resp = client.post(
                f"{sb_url}/rest/v1/app_runtime_settings",
                headers={
                    "apikey": service_key,
                    "Authorization": f"Bearer {service_key}",
                    "Content-Type": "application/json",
                    "Prefer": "resolution=merge-duplicates,return=minimal",
                },
                params={"on_conflict": "key"},
                json=rows,
            )
        return resp.status_code < 400
    except httpx.HTTPError:
        return False


def reset_runtime_ai_overrides() -> None:
    """Clear in-memory runtime AI overrides (used by unit tests)."""
    global _SUPABASE_HYDRATED, _LAST_STORAGE_MODE
    with _RUNTIME_LOCK:
        _RUNTIME_AI_OVERRIDES.clear()
        _SUPABASE_HYDRATED = False
        _LAST_STORAGE_MODE = "local_env"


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


def load_merged_env(
    env_file: Path = ROOT_ENV_FILE,
    *,
    include_runtime: bool = True,
) -> dict[str, str]:
    """Merge root .env file, process environment, and runtime admin overrides."""
    values: dict[str, str] = {}
    if env_file.is_file():
        values.update(parse_env_text(env_file.read_text(encoding="utf-8")))
    for k, v in os.environ.items():
        values[k] = v
    if include_runtime:
        with _RUNTIME_LOCK:
            for k, v in _RUNTIME_AI_OVERRIDES.items():
                values[k] = v
    return values


@dataclass(frozen=True)
class Settings:
    """Strongly-typed backend settings resolved from root .env, os.environ, and runtime overrides."""

    llm_provider_mode: str = "opencode"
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
        base = self.opencode_base_url.rstrip("/")
        if base.endswith("/chat/completions"):
            return base
        return f"{base}/chat/completions"

    @property
    def kenari_chat_url(self) -> str:
        base = self.kenari_base_url.rstrip("/")
        if not base:
            return ""
        if base.endswith("/chat/completions"):
            return base
        return f"{base}/chat/completions" if base.endswith("/v1") else f"{base}/v1/chat/completions"


def get_settings(env_file: Path = ROOT_ENV_FILE) -> Settings:
    """Load current Settings snapshot from disk, process environment, and runtime overrides."""
    if env_file == ROOT_ENV_FILE:
        _hydrate_from_supabase_once(env_file)
    vals = load_merged_env(env_file, include_runtime=(env_file == ROOT_ENV_FILE))
    raw_mode = vals.get("LLM_PROVIDER_MODE", "opencode").strip().lower()
    provider_mode = raw_mode if raw_mode in VALID_PROVIDER_MODES else "opencode"
    return Settings(
        llm_provider_mode=provider_mode,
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


def get_ai_settings_snapshot(
    env_file: Path = ROOT_ENV_FILE,
    *,
    include_raw_secrets: bool = False,
) -> dict[str, Any]:
    """Return masked AI connection settings for the admin panel."""
    cfg = get_settings(env_file)
    with _RUNTIME_LOCK:
        storage_mode = _LAST_STORAGE_MODE
    data: dict[str, Any] = {
        "provider_mode": cfg.llm_provider_mode,
        "base_url": cfg.opencode_base_url,
        "model": cfg.opencode_model,
        "guardrail_model": cfg.guardrail_model,
        "session_id": cfg.opencode_session,
        "api_key_masked": mask_secret(cfg.opencode_api_key),
        "api_key_configured": bool(cfg.opencode_api_key),
        "fallback_base_url": cfg.kenari_base_url,
        "fallback_model": cfg.kenari_fallback_model,
        "fallback_guardrail_model": cfg.kenari_guardrail_model,
        "embedding_model": cfg.embedding_model,
        "fallback_api_key_masked": mask_secret(cfg.kenari_api_key),
        "fallback_api_key_configured": bool(cfg.kenari_api_key),
        "tavily_api_key_masked": mask_secret(cfg.tavily_api_key),
        "tavily_api_key_configured": bool(cfg.tavily_api_key),
        "storage_mode": storage_mode,
    }
    if include_raw_secrets:
        data["api_key"] = cfg.opencode_api_key
        data["fallback_api_key"] = cfg.kenari_api_key
        data["tavily_api_key"] = cfg.tavily_api_key
    return data


def update_ai_settings(
    payload: dict[str, Any],
    env_file: Path = ROOT_ENV_FILE,
) -> dict[str, Any]:
    """Validate and persist AI connection settings across runtime memory, Supabase, and .env."""
    global _LAST_STORAGE_MODE
    updates: dict[str, str] = {}

    if "provider_mode" in payload and payload["provider_mode"] is not None:
        mode = str(payload["provider_mode"]).strip().lower()
        if mode not in VALID_PROVIDER_MODES:
            raise ValueError("Mode layanan tidak valid. Pilih opencode, direct, atau 9router.")
        updates["LLM_PROVIDER_MODE"] = mode

    if "base_url" in payload and payload["base_url"] is not None:
        cleaned = _validate_http_url(str(payload["base_url"]), "Alamat server AI utama")
        if not cleaned:
            raise ValueError("Alamat server AI utama wajib diisi.")
        updates["OPENCODE_BASE_URL"] = cleaned

    if "model" in payload and payload["model"] is not None:
        cleaned = str(payload["model"]).strip()
        if not cleaned:
            raise ValueError("Nama model utama wajib diisi.")
        updates["OPENCODE_MODEL"] = cleaned

    if "guardrail_model" in payload and payload["guardrail_model"] is not None:
        cleaned = str(payload["guardrail_model"]).strip()
        if cleaned:
            updates["GUARDRAIL_MODEL"] = cleaned

    if "session_id" in payload and payload["session_id"] is not None:
        cleaned = str(payload["session_id"]).strip()
        if cleaned:
            updates["OPENCODE_SESSION"] = cleaned

    if "api_key" in payload and payload["api_key"]:
        raw = str(payload["api_key"]).strip()
        if raw and not raw.startswith("****"):
            updates["OPENCODE_API_KEY"] = raw

    if "fallback_base_url" in payload and payload["fallback_base_url"] is not None:
        updates["KENARI_BASE_URL"] = _validate_http_url(
            str(payload["fallback_base_url"]), "Alamat server fallback"
        )

    if "fallback_model" in payload and payload["fallback_model"] is not None:
        cleaned = str(payload["fallback_model"]).strip()
        if cleaned:
            updates["KENARI_FALLBACK_MODEL"] = cleaned

    if "fallback_guardrail_model" in payload and payload["fallback_guardrail_model"] is not None:
        cleaned = str(payload["fallback_guardrail_model"]).strip()
        if cleaned:
            updates["KENARI_GUARDRAIL_MODEL"] = cleaned

    if "embedding_model" in payload and payload["embedding_model"] is not None:
        cleaned = str(payload["embedding_model"]).strip()
        if cleaned:
            updates["KENARI_EMBEDDING_MODEL"] = cleaned

    if "fallback_api_key" in payload and payload["fallback_api_key"]:
        raw = str(payload["fallback_api_key"]).strip()
        if raw and not raw.startswith("****"):
            updates["KENARI_API_KEY"] = raw

    if "tavily_api_key" in payload and payload["tavily_api_key"]:
        raw = str(payload["tavily_api_key"]).strip()
        if raw and not raw.startswith("****"):
            updates["TAVILY_API_KEY"] = raw

    if updates:
        if env_file == ROOT_ENV_FILE:
            with _RUNTIME_LOCK:
                _RUNTIME_AI_OVERRIDES.update(updates)
        saved_sb = _save_to_supabase(updates, env_file) if env_file == ROOT_ENV_FILE else False
        saved_env = write_env_updates(updates, env_file)
        with _RUNTIME_LOCK:
            if saved_sb:
                _LAST_STORAGE_MODE = "supabase"
            elif saved_env:
                _LAST_STORAGE_MODE = "local_env"
            else:
                _LAST_STORAGE_MODE = "memory"

    return get_ai_settings_snapshot(env_file)
