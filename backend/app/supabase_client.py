"""Lightweight Supabase REST helper using httpx."""

from __future__ import annotations

import base64
import datetime as dt
import hashlib
import hmac
import re
import secrets
from typing import Any

import httpx

from .config import Settings, get_settings
from .llm import embed_text
from .nutrition import normalize_goal_for_db, search_fallback_catalog

_POSTGREST_META_RE = re.compile(r"[,()*\\]")
_WIB_TZ = dt.timezone(dt.timedelta(hours=7))


def _sanitize_postgrest_query(query: str) -> str:
    """Strip PostgREST filter delimiters so user search input cannot alter filter syntax."""
    return _POSTGREST_META_RE.sub(" ", query).strip()


def _parse_utc_iso(raw: object) -> dt.datetime | None:
    text = str(raw or "").strip()
    if not text:
        return None
    try:
        parsed = dt.datetime.fromisoformat(text.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=dt.timezone.utc)
        return parsed.astimezone(dt.timezone.utc)
    except ValueError:
        return None


_SENSITIVE_MEMORY_PATTERNS = (
    re.compile(r"\b(?:password|kata\s*sandi|pin\s*atm|cvv|otp|api[_\s-]?key|secret[_\s-]?key|access[_\s-]?token)\b", re.IGNORECASE),
    re.compile(r"\b(?:sk-[A-Za-z0-9]{16,}|tvly-[A-Za-z0-9_-]{12,}|sb_secret_[A-Za-z0-9_-]{12,}|ghp_[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_-]{20,})\b"),
    re.compile(r"\b(?:\d[ -]?){13,19}\b"),  # credit card / NIK 16-digit numbers
)


def contains_sensitive_memory(text: str) -> bool:
    """Return True if text contains passwords, tokens, card numbers, or ID numbers."""
    cleaned = str(text or "").strip()
    if not cleaned:
        return False
    return any(pat.search(cleaned) for pat in _SENSITIVE_MEMORY_PATTERNS)


def _encrypt_token(raw: str, secret_key: str) -> str:
    """Encrypt OAuth token with stdlib HMAC-SHA256 stream cipher when key is present."""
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


def _decrypt_token(stored: str, secret_key: str) -> str:
    """Decrypt enc1-prefixed OAuth token; passes through legacy plaintext tokens."""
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


def _memory_tokens(text: str) -> set[str]:
    return set(re.sub(r"[^a-z0-9\s]", " ", str(text or "").lower()).split())


def is_duplicate_memory(existing: str, candidate: str) -> bool:
    """Detect exact or near-duplicate memory strings to prevent redundant rows."""
    a_tokens = _memory_tokens(existing)
    b_tokens = _memory_tokens(candidate)
    if not a_tokens or not b_tokens:
        return False
    if a_tokens == b_tokens:
        return True
    overlap = len(a_tokens & b_tokens) / max(len(a_tokens), len(b_tokens))
    return overlap >= 0.85


class SupabaseClient:
    """Thin REST wrapper around PostgREST endpoints on Supabase."""

    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()

    @property
    def configured(self) -> bool:
        return bool(self.settings.supabase_url and (self.settings.supabase_service_role_key or self.settings.supabase_anon_key))

    def _headers(self, *, use_service_role: bool = False, user_jwt: str | None = None) -> dict[str, str]:
        api_key = (
            self.settings.supabase_service_role_key
            if use_service_role and self.settings.supabase_service_role_key
            else self.settings.supabase_anon_key
        )
        headers = {
            "apikey": api_key,
            "Content-Type": "application/json",
        }
        token = api_key if use_service_role else (user_jwt or api_key)
        if token and not token.startswith(("sb_secret_", "sb_publishable_")):
            headers["Authorization"] = f"Bearer {token}"
        return headers

    def search_nutrition_items(self, query: str, limit: int = 8) -> list[dict[str, Any]]:
        """Query public.nutrition_items via PostgREST ilike and supplement from local TKPI CSV."""
        cleaned = _sanitize_postgrest_query(query)
        if not self.configured:
            return search_fallback_catalog(cleaned, limit=limit)

        params: dict[str, str] = {
            "select": "id,source_code,food_name,category,source,kcal_per_100g,protein_g,carbs_g,fat_g,fiber_g",
            "order": "food_name.asc",
            "limit": str(limit),
        }
        if cleaned:
            params["or"] = f"(food_name.ilike.*{cleaned}*,category.ilike.*{cleaned}*)"

        db_rows: list[dict[str, Any]] = []
        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.get(
                    f"{self.settings.supabase_rest_url}/nutrition_items",
                    headers=self._headers(),
                    params=params,
                )
            if resp.status_code < 400:
                rows = resp.json()
                if isinstance(rows, list):
                    db_rows = rows
        except httpx.HTTPError:
            pass

        if len(db_rows) >= limit:
            return db_rows[:limit]

        # shortcut: merge full local TKPI CSV results while Supabase only holds seed rows
        seen = {str(r.get("food_name", "")).strip().lower() for r in db_rows}
        merged = list(db_rows)
        for item in search_fallback_catalog(cleaned, limit=limit * 2):
            key = str(item.get("food_name", "")).strip().lower()
            if key not in seen:
                seen.add(key)
                merged.append(item)
                if len(merged) >= limit:
                    break
        return merged

    def search_nutrition_hybrid(self, query: str, limit: int = 8) -> list[dict[str, Any]]:
        """Query pgvector+tsvector RPC on Supabase; falls back to ilike if unavailable."""
        # shortcut: falls back to ilike until backend/sql/002_hybrid_search_and_storage.sql is applied
        cleaned = _sanitize_postgrest_query(query)
        if not self.configured or not cleaned:
            return self.search_nutrition_items(cleaned, limit=limit)

        embedding = embed_text(cleaned, settings=self.settings)
        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.post(
                    f"{self.settings.supabase_rest_url}/rpc/search_nutrition_hybrid",
                    headers=self._headers(),
                    json={
                        "query_text": cleaned,
                        "query_embedding": embedding,
                        "match_count": max(1, min(25, limit)),
                    },
                )
            if resp.status_code < 400:
                rows = resp.json()
                if isinstance(rows, list) and rows:
                    return rows
        except httpx.HTTPError:
            pass
        return self.search_nutrition_items(cleaned, limit=limit)

    def create_channel_link_code(
        self,
        *,
        user_id: str,
        channel: str,
        user_jwt: str,
    ) -> dict[str, Any]:
        """Generate a 6-digit OTP valid for 5 minutes in public.channel_links as the verified user."""
        code = f"{secrets.randbelow(900000) + 100000}"
        expires_at = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(minutes=5)).isoformat()

        if not self.configured or not user_jwt:
            return {
                "channel": channel,
                "link_code": code,
                "link_code_expires_at": expires_at,
                "persisted": False,
            }

        payload = {
            "user_id": user_id,
            "channel": channel,
            "link_code": code,
            "link_code_expires_at": expires_at,
            "verified_at": None,
        }
        headers = self._headers(user_jwt=user_jwt)
        headers["Prefer"] = "resolution=merge-duplicates,return=representation"
        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.post(
                    f"{self.settings.supabase_rest_url}/channel_links",
                    headers=headers,
                    params={"on_conflict": "user_id,channel"},
                    json=payload,
                )
            if resp.status_code < 400:
                return {
                    "channel": channel,
                    "link_code": code,
                    "link_code_expires_at": expires_at,
                    "persisted": True,
                }
        except httpx.HTTPError:
            pass

        return {
            "channel": channel,
            "link_code": code,
            "link_code_expires_at": expires_at,
            "persisted": False,
        }

    def verify_channel_link_code(
        self,
        *,
        channel: str,
        external_id: str,
        code: str,
    ) -> dict[str, Any]:
        """Verify 6-digit OTP sent by a user on OpenWA or Telegram and consume the code."""
        if not self.configured or not self.settings.supabase_service_role_key:
            return {"linked": False, "reason": "Konfigurasi backend belum mengaktifkan penautan kanal."}

        headers = self._headers(use_service_role=True)
        now_utc = dt.datetime.now(dt.timezone.utc)
        params = {
            "select": "id,user_id,link_code_expires_at",
            "channel": f"eq.{channel}",
            "link_code": f"eq.{code.strip()}",
            "limit": "1",
        }
        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.get(f"{self.settings.supabase_rest_url}/channel_links", headers=headers, params=params)
                if resp.status_code >= 400:
                    return {"linked": False, "reason": "Kode OTP tidak dapat diverifikasi."}
                rows = resp.json()
                if not isinstance(rows, list) or not rows:
                    return {"linked": False, "reason": "Kode OTP tidak ditemukan atau sudah terpakai."}
                row = rows[0]
                expires_dt = _parse_utc_iso(row.get("link_code_expires_at"))
                if not expires_dt or expires_dt < now_utc:
                    return {"linked": False, "reason": "Kode OTP sudah kedaluwarsa. Buat ulang kode 6 digit di app."}
                patch = client.patch(
                    f"{self.settings.supabase_rest_url}/channel_links",
                    headers=headers,
                    params={"id": f"eq.{row['id']}"},
                    json={
                        "external_user_id": external_id,
                        "verified_at": now_utc.isoformat(),
                        "link_code": None,
                        "link_code_expires_at": None,
                    },
                )
                if patch.status_code < 400:
                    return {"linked": True, "user_id": str(row["user_id"])}
        except httpx.HTTPError:
            pass
        return {"linked": False, "reason": "Gagal menghubungkan akun."}

    def get_linked_channel_external_id(
        self,
        *,
        user_id: str,
        channel: str = "telegram",
        user_jwt: str | None = None,
        from_webhook: bool = False,
    ) -> str | None:
        """Return verified external_user_id (e.g. Telegram chat_id) for an authenticated user."""
        if not self.configured or not user_id:
            return None
        headers = self._headers(
            use_service_role=from_webhook or (not user_jwt and bool(self.settings.supabase_service_role_key)),
            user_jwt=user_jwt,
        )
        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.get(
                    f"{self.settings.supabase_rest_url}/channel_links",
                    headers=headers,
                    params={
                        "select": "external_user_id",
                        "user_id": f"eq.{user_id}",
                        "channel": f"eq.{channel}",
                        "verified_at": "not.is.null",
                        "limit": "1",
                    },
                )
            if resp.status_code < 400:
                rows = resp.json()
                if isinstance(rows, list) and rows and rows[0].get("external_user_id"):
                    return str(rows[0]["external_user_id"])
        except httpx.HTTPError:
            pass
        return None

    def get_user_profile(self, *, user_id: str, user_jwt: str | None = None) -> dict[str, Any]:
        """Fetch user profile row from public.user_profiles for ask context enrichment."""
        if not self.configured or not user_id:
            return {}
        headers = self._headers(use_service_role=not bool(user_jwt), user_jwt=user_jwt)
        try:
            with httpx.Client(timeout=6.0) as client:
                resp = client.get(
                    f"{self.settings.supabase_rest_url}/user_profiles",
                    headers=headers,
                    params={
                        "select": "nickname,gender,age_years,weight_kg,height_cm,activity_level,goal,target_kcal,target_protein_g,allergies,dinner_reminder_time",
                        "id": f"eq.{user_id}",
                        "limit": "1",
                    },
                )
            if resp.status_code >= 400:
                return {}
            rows = resp.json()
            if not isinstance(rows, list) or not rows:
                return {}
            p = rows[0]
            return {
                "name": p.get("nickname") or "Anda",
                "gender": p.get("gender"),
                "age": p.get("age_years"),
                "weight_kg": p.get("weight_kg"),
                "height_cm": p.get("height_cm"),
                "activity_factor": p.get("activity_level"),
                "goal": p.get("goal"),
                "target_kcal": p.get("target_kcal"),
                "target_protein_g": p.get("target_protein_g"),
                "allergies": p.get("allergies") if isinstance(p.get("allergies"), list) else [],
                "preferred_meal_time": p.get("dinner_reminder_time") or "19:00",
            }
        except (httpx.HTTPError, ValueError):
            return {}

    def resolve_channel_user(self, *, channel: str, external_id: str) -> dict[str, Any]:
        """Load linked user profile and today's remaining macros for verified webhook senders."""
        if not self.configured or not external_id or not self.settings.supabase_service_role_key:
            return {}

        headers = self._headers(use_service_role=True)
        try:
            with httpx.Client(timeout=8.0) as client:
                link_resp = client.get(
                    f"{self.settings.supabase_rest_url}/channel_links",
                    headers=headers,
                    params={
                        "select": "user_id",
                        "channel": f"eq.{channel}",
                        "external_user_id": f"eq.{external_id}",
                        "verified_at": "not.is.null",
                        "limit": "1",
                    },
                )
                if link_resp.status_code >= 400:
                    return {}
                links = link_resp.json()
                if not isinstance(links, list) or not links:
                    return {}
                user_id = str(links[0]["user_id"])
                prof_resp = client.get(
                    f"{self.settings.supabase_rest_url}/user_profiles",
                    headers=headers,
                    params={
                        "select": "nickname,gender,age_years,weight_kg,height_cm,activity_level,goal,target_kcal,target_protein_g,allergies,dinner_reminder_time",
                        "id": f"eq.{user_id}",
                        "limit": "1",
                    },
                )
                if prof_resp.status_code >= 400:
                    return {"user_id": user_id}
                profs = prof_resp.json()
                if isinstance(profs, list) and profs:
                    p = profs[0]
                    target_kcal = int(p.get("target_kcal") or 1850)
                    target_pro = int(p.get("target_protein_g") or 60)
                    start_wib = dt.datetime.now(_WIB_TZ).replace(hour=0, minute=0, second=0, microsecond=0)
                    logs_resp = client.get(
                        f"{self.settings.supabase_rest_url}/food_logs",
                        headers=headers,
                        params={
                            "select": "meal_type,food_name,portion_gram,calories_kcal,protein_g,carbs_g,fat_g,sugar_g,sodium_mg,fiber_g,logged_at",
                            "user_id": f"eq.{user_id}",
                            "logged_at": f"gte.{start_wib.astimezone(dt.timezone.utc).isoformat()}",
                            "order": "logged_at.desc",
                            "limit": "20",
                        },
                    )
                    if logs_resp.status_code == 400:
                        logs_resp = client.get(
                            f"{self.settings.supabase_rest_url}/food_logs",
                            headers=headers,
                            params={
                                "select": "meal_type,food_name,portion_gram,calories_kcal,protein_g,carbs_g,fat_g,logged_at",
                                "user_id": f"eq.{user_id}",
                                "logged_at": f"gte.{start_wib.astimezone(dt.timezone.utc).isoformat()}",
                                "order": "logged_at.desc",
                                "limit": "20",
                            },
                        )
                    consumed_kcal = 0.0
                    consumed_pro = 0.0
                    consumed_sugar = 0.0
                    consumed_sodium = 0.0
                    consumed_fiber = 0.0
                    today_foods: list[dict[str, Any]] = []
                    if logs_resp.status_code < 400:
                        log_rows = logs_resp.json()
                        if isinstance(log_rows, list):
                            consumed_kcal = sum(float(r.get("calories_kcal") or 0) for r in log_rows)
                            consumed_pro = sum(float(r.get("protein_g") or 0) for r in log_rows)
                            consumed_sugar = sum(float(r.get("sugar_g") or 0) for r in log_rows)
                            consumed_sodium = sum(float(r.get("sodium_mg") or 0) for r in log_rows)
                            consumed_fiber = sum(float(r.get("fiber_g") or 0) for r in log_rows)
                            today_foods = log_rows[:15]
                    return {
                        "user_id": user_id,
                        "name": p.get("nickname") or "Anda",
                        "gender": p.get("gender"),
                        "age": p.get("age_years"),
                        "weight_kg": p.get("weight_kg"),
                        "height_cm": p.get("height_cm"),
                        "activity_factor": p.get("activity_level"),
                        "goal": p.get("goal"),
                        "target_kcal": target_kcal,
                        "remaining_kcal": max(0, round(target_kcal - consumed_kcal)),
                        "remaining_protein_g": max(0, round(target_pro - consumed_pro)),
                        "consumed_sugar_g": round(consumed_sugar, 1),
                        "consumed_sodium_mg": round(consumed_sodium),
                        "consumed_fiber_g": round(consumed_fiber, 1),
                        "today_foods": today_foods,
                        "allergies": p.get("allergies") or [],
                        "preferred_meal_time": p.get("dinner_reminder_time") or "19:00",
                    }
        except httpx.HTTPError:
            pass
        return {}

    def upsert_user_profile(
        self,
        *,
        user_id: str,
        profile_patch: dict[str, Any],
        user_jwt: str,
    ) -> bool:
        """Persist user profile updates into public.user_profiles under user RLS."""
        if not self.configured or not user_jwt:
            return False

        row = {"id": user_id, **profile_patch}
        if "goal" in row:
            row["goal"] = normalize_goal_for_db(str(row["goal"]))

        headers = self._headers(user_jwt=user_jwt)
        headers["Prefer"] = "resolution=merge-duplicates"
        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.post(
                    f"{self.settings.supabase_rest_url}/user_profiles",
                    headers=headers,
                    params={"on_conflict": "id"},
                    json=row,
                )
            return resp.status_code < 400
        except httpx.HTTPError:
            return False

    def upsert_nutrition_item(
        self,
        payload: dict[str, Any],
        *,
        item_id: str | None = None,
        user_jwt: str,
    ) -> dict[str, Any] | None:
        """Create or update a nutrition item under the authenticated admin's RLS policy."""
        if not self.configured:
            return {"id": item_id or "local-sim", **payload}
        if not user_jwt:
            return None

        headers = self._headers(user_jwt=user_jwt)
        headers["Prefer"] = "return=representation"
        try:
            with httpx.Client(timeout=8.0) as client:
                if item_id:
                    resp = client.patch(
                        f"{self.settings.supabase_rest_url}/nutrition_items",
                        headers=headers,
                        params={"id": f"eq.{item_id}"},
                        json=payload,
                    )
                else:
                    resp = client.post(
                        f"{self.settings.supabase_rest_url}/nutrition_items",
                        headers=headers,
                        json=payload,
                    )
                if resp.status_code < 400:
                    rows = resp.json()
                    return rows[0] if isinstance(rows, list) and rows else {"id": item_id, **payload}
        except httpx.HTTPError:
            pass
        return None

    def delete_nutrition_item(self, item_id: str, *, user_jwt: str) -> bool:
        if not self.configured:
            return True
        if not user_jwt:
            return False
        headers = self._headers(user_jwt=user_jwt)
        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.delete(
                    f"{self.settings.supabase_rest_url}/nutrition_items",
                    headers=headers,
                    params={"id": f"eq.{item_id}"},
                )
            return resp.status_code < 400
        except httpx.HTTPError:
            return False

    def get_calendar_integration(self, *, user_id: str) -> dict[str, Any] | None:
        if not self.configured or not user_id or not self.settings.supabase_service_role_key:
            return None
        headers = self._headers(use_service_role=True)
        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.get(
                    f"{self.settings.supabase_rest_url}/user_integrations",
                    headers=headers,
                    params={
                        "select": "id,provider,scopes,encrypted_refresh_token,token_expires_at",
                        "user_id": f"eq.{user_id}",
                        "provider": "eq.google_calendar",
                        "limit": "1",
                    },
                )
            if resp.status_code < 400:
                rows = resp.json()
                if isinstance(rows, list) and rows:
                    row = dict(rows[0])
                    enc_key = self.settings.calendar_token_encryption_key or self.settings.supabase_service_role_key
                    raw_tok = str(row.get("encrypted_refresh_token") or "")
                    if raw_tok:
                        row["encrypted_refresh_token"] = _decrypt_token(raw_tok, enc_key)
                    return row
        except httpx.HTTPError:
            pass
        return None

    def save_calendar_integration(
        self,
        *,
        user_id: str,
        access_token: str,
        refresh_token: str | None,
        expires_at: str | None,
    ) -> bool:
        if not self.configured or not user_id or not self.settings.supabase_service_role_key:
            return False
        headers = self._headers(use_service_role=True)
        headers["Prefer"] = "resolution=merge-duplicates"
        enc_key = self.settings.calendar_token_encryption_key or self.settings.supabase_service_role_key
        protected_tok = _encrypt_token(refresh_token or access_token, enc_key)
        payload = {
            "user_id": user_id,
            "provider": "google_calendar",
            "scopes": ["https://www.googleapis.com/auth/calendar.events"],
            "encrypted_refresh_token": protected_tok,
            "token_expires_at": expires_at,
        }
        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.post(
                    f"{self.settings.supabase_rest_url}/user_integrations",
                    headers=headers,
                    params={"on_conflict": "user_id,provider"},
                    json=payload,
                )
            return resp.status_code < 400
        except httpx.HTTPError:
            return False

    def list_user_memories(
        self,
        *,
        user_id: str,
        user_jwt: str | None = None,
        limit: int = 20,
        from_webhook: bool = False,
        include_superseded: bool = False,
    ) -> list[dict[str, Any]]:
        """Fetch active structured memories (rule/fact/episode) from public.user_semantic_memories."""
        if not self.configured or not user_id:
            return []
        if not user_jwt and not (from_webhook and self.settings.supabase_service_role_key):
            return []

        headers = self._headers(use_service_role=from_webhook and not user_jwt, user_jwt=user_jwt)
        params: dict[str, str] = {
            "select": "id,kind,key,memory_type,content,created_at,superseded_at,expires_at",
            "user_id": f"eq.{user_id}",
            "order": "created_at.desc",
            "limit": str(max(1, min(50, limit))),
        }
        if not include_superseded:
            params["superseded_at"] = "is.null"

        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.get(
                    f"{self.settings.supabase_rest_url}/user_semantic_memories",
                    headers=headers,
                    params=params,
                )
                if resp.status_code == 400:
                    # Fallback for v1 schema before migration 005 is applied
                    resp = client.get(
                        f"{self.settings.supabase_rest_url}/user_semantic_memories",
                        headers=headers,
                        params={
                            "select": "id,memory_type,content,created_at",
                            "user_id": f"eq.{user_id}",
                            "order": "created_at.desc",
                            "limit": str(max(1, min(30, limit))),
                        },
                    )
            if resp.status_code < 400:
                rows = resp.json()
                if isinstance(rows, list):
                    now_utc = dt.datetime.now(dt.timezone.utc)
                    active: list[dict[str, Any]] = []
                    for row in rows:
                        if not isinstance(row, dict):
                            continue
                        exp = _parse_utc_iso(row.get("expires_at"))
                        if exp is not None and exp <= now_utc:
                            continue
                        if not row.get("kind"):
                            row["kind"] = "rule" if row.get("memory_type") == "dislike" else "fact"
                        active.append(row)
                    return active
        except httpx.HTTPError:
            pass
        return []

    def search_user_episodes(
        self,
        *,
        user_id: str,
        query: str,
        user_jwt: str | None = None,
        limit: int = 4,
        from_webhook: bool = False,
        existing_memories: list[dict[str, Any]] | None = None,
    ) -> list[dict[str, Any]]:
        """Retrieve top-k relevant active episode memories via pgvector RPC with text fallback."""
        if not self.configured or not user_id or not query.strip():
            return []
        if not user_jwt and not (from_webhook and self.settings.supabase_service_role_key):
            return []

        headers = self._headers(use_service_role=from_webhook and not user_jwt, user_jwt=user_jwt)
        vec = embed_text(query, settings=self.settings)
        if vec:
            try:
                with httpx.Client(timeout=8.0) as client:
                    resp = client.post(
                        f"{self.settings.supabase_rest_url}/rpc/search_user_episodes",
                        headers=headers,
                        json={
                            "target_user_id": user_id,
                            "query_embedding": f"[{','.join(f'{x:.6f}' for x in vec)}]",
                            "match_count": max(1, min(12, limit)),
                        },
                    )
                if resp.status_code < 400 and isinstance(resp.json(), list):
                    return resp.json()
            except httpx.HTTPError:
                pass

        # Text overlap fallback over active episodes
        q_tokens = _memory_tokens(query)
        source_mems = (
            existing_memories
            if existing_memories is not None
            else self.list_user_memories(
                user_id=user_id,
                user_jwt=user_jwt,
                limit=30,
                from_webhook=from_webhook,
            )
        )
        episodes = [m for m in source_mems if m.get("kind") == "episode"]
        scored: list[tuple[int, dict[str, Any]]] = []
        for ep in episodes:
            overlap = len(q_tokens & _memory_tokens(str(ep.get("content", ""))))
            if overlap > 0:
                scored.append((overlap, ep))
        scored.sort(key=lambda item: item[0], reverse=True)
        return [ep for _, ep in scored[:limit]]

    def save_user_memory(
        self,
        *,
        user_id: str,
        content: str,
        kind: str = "fact",
        key: str | None = None,
        memory_type: str = "preference",
        source_message_id: str | None = None,
        expires_at: str | None = None,
        source_type: str = "user_message",
        user_jwt: str | None = None,
        from_webhook: bool = False,
        existing_memories: list[dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        """Persist rule/fact/episode memory with dedup, single-key supersede, and poisoning guards."""
        if source_type != "user_message":
            return {"action": "rejected", "reason": "non_user_source"}
        cleaned = content.strip()[:400]
        if not self.configured or not user_id or not cleaned:
            return {"action": "ignored", "reason": "empty_or_unconfigured"}
        if contains_sensitive_memory(cleaned):
            return {"action": "rejected", "reason": "sensitive_data"}
        if not user_jwt and not (from_webhook and self.settings.supabase_service_role_key):
            return {"action": "ignored", "reason": "unauthenticated"}

        safe_kind = kind if kind in {"rule", "fact", "episode"} else "fact"
        safe_key = re.sub(r"[^a-z0-9_]", "_", key.strip().lower())[:64] if key and key.strip() else None
        safe_type = memory_type if memory_type in {"preference", "habit", "dislike"} else "preference"
        headers = self._headers(use_service_role=from_webhook and not user_jwt, user_jwt=user_jwt)

        existing = (
            existing_memories
            if existing_memories is not None
            else self.list_user_memories(
                user_id=user_id,
                user_jwt=user_jwt,
                limit=40,
                from_webhook=from_webhook,
            )
        )
        for row in existing:
            if is_duplicate_memory(str(row.get("content", "")), cleaned):
                return {"action": "ignored", "reason": "duplicate", "id": row.get("id")}

        # Bulk-supersede active fact/rule with same (user_id, key) in one PATCH
        superseded_ids: list[str] = []
        if safe_key and safe_kind in {"fact", "rule"}:
            superseded_ids = [str(row["id"]) for row in existing if row.get("key") == safe_key and row.get("id")]
            now_iso = dt.datetime.now(dt.timezone.utc).isoformat()
            try:
                with httpx.Client(timeout=8.0) as client:
                    client.patch(
                        f"{self.settings.supabase_rest_url}/user_semantic_memories",
                        headers=headers,
                        params={
                            "user_id": f"eq.{user_id}",
                            "key": f"eq.{safe_key}",
                            "superseded_at": "is.null",
                        },
                        json={"superseded_at": now_iso},
                    )
            except httpx.HTTPError:
                pass

        payload: dict[str, Any] = {
            "user_id": user_id,
            "kind": safe_kind,
            "memory_type": safe_type,
            "content": cleaned,
        }
        if safe_key:
            payload["key"] = safe_key
        if source_message_id:
            payload["source_message_id"] = source_message_id
        if expires_at:
            payload["expires_at"] = expires_at
        if safe_kind == "episode":
            vec = embed_text(cleaned, settings=self.settings)
            if vec:
                payload["embedding"] = f"[{','.join(f'{x:.6f}' for x in vec)}]"

        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.post(
                    f"{self.settings.supabase_rest_url}/user_semantic_memories",
                    headers=headers,
                    json=payload,
                )
                if resp.status_code == 409 and safe_key:
                    # Concurrent supersede race: force supersede active key then retry once
                    now_iso = dt.datetime.now(dt.timezone.utc).isoformat()
                    client.patch(
                        f"{self.settings.supabase_rest_url}/user_semantic_memories",
                        headers=headers,
                        params={
                            "user_id": f"eq.{user_id}",
                            "key": f"eq.{safe_key}",
                            "superseded_at": "is.null",
                        },
                        json={"superseded_at": now_iso},
                    )
                    resp = client.post(
                        f"{self.settings.supabase_rest_url}/user_semantic_memories",
                        headers=headers,
                        json=payload,
                    )
                if resp.status_code == 400:
                    resp = client.post(
                        f"{self.settings.supabase_rest_url}/user_semantic_memories",
                        headers=headers,
                        json={"user_id": user_id, "memory_type": safe_type, "content": cleaned},
                    )
            if resp.status_code < 400:
                return {
                    "action": "superseded" if superseded_ids else "added",
                    "superseded_ids": superseded_ids,
                    "kind": safe_kind,
                    "key": safe_key,
                }
        except httpx.HTTPError:
            pass
        return {"action": "failed", "reason": "storage_error"}

    def forget_user_memory(
        self,
        *,
        user_id: str,
        key: str | None = None,
        query: str | None = None,
        user_jwt: str | None = None,
        from_webhook: bool = False,
    ) -> dict[str, int]:
        """Permanently delete matching memories (active + superseded + embeddings) and derived summaries."""
        if not self.configured or not user_id or (not key and not query):
            return {"deleted_memories": 0, "deleted_summaries": 0}
        if not user_jwt and not (from_webhook and self.settings.supabase_service_role_key):
            return {"deleted_memories": 0, "deleted_summaries": 0}

        headers = self._headers(use_service_role=from_webhook and not user_jwt, user_jwt=user_jwt)
        all_rows = self.list_user_memories(
            user_id=user_id,
            user_jwt=user_jwt,
            limit=50,
            from_webhook=from_webhook,
            include_superseded=True,
        )
        safe_key = re.sub(r"[^a-z0-9_]", "_", key.strip().lower()) if key and key.strip() else None
        q_tokens = _memory_tokens(query or "")
        target_ids: list[str] = []
        for row in all_rows:
            row_key = str(row.get("key") or "").lower()
            row_tokens = _memory_tokens(str(row.get("content", "")))
            # Match by exact key or whole-word token subset (never raw substring, so 'ikan' won't match 'berikan')
            if (safe_key and row_key == safe_key) or (q_tokens and q_tokens <= row_tokens):
                if row.get("id"):
                    target_ids.append(str(row["id"]))

        deleted_memories = 0
        if target_ids:
            try:
                with httpx.Client(timeout=8.0) as client:
                    resp = client.delete(
                        f"{self.settings.supabase_rest_url}/user_semantic_memories",
                        headers={**headers, "Prefer": "return=representation"},
                        params={
                            "id": f"in.({','.join(target_ids)})",
                            "user_id": f"eq.{user_id}",
                        },
                    )
                if resp.status_code < 400:
                    data = resp.json()
                    deleted_memories = len(data) if isinstance(data, list) else len(target_ids)
            except httpx.HTTPError:
                pass

        deleted_summaries = 0
        if deleted_memories > 0:
            try:
                with httpx.Client(timeout=8.0) as client:
                    s_resp = client.delete(
                        f"{self.settings.supabase_rest_url}/chat_messages",
                        headers={**headers, "Prefer": "return=representation"},
                        params={"user_id": f"eq.{user_id}", "is_summary": "eq.true"},
                    )
                if s_resp.status_code < 400 and isinstance(s_resp.json(), list):
                    deleted_summaries = len(s_resp.json())
            except httpx.HTTPError:
                pass
        return {"deleted_memories": deleted_memories, "deleted_summaries": deleted_summaries}

    def list_chat_messages(
        self,
        *,
        user_id: str,
        channel: str = "web",
        limit: int = 12,
        user_jwt: str | None = None,
        from_webhook: bool = False,
        since_iso: str | None = None,
    ) -> list[dict[str, str]]:
        """Load recent session messages for (user_id, channel) in chronological order."""
        if not self.configured or not user_id:
            return []
        if not user_jwt and not (from_webhook and self.settings.supabase_service_role_key):
            return []
        ch = channel if channel in {"web", "openwa", "telegram"} else "web"
        headers = self._headers(use_service_role=from_webhook and not user_jwt, user_jwt=user_jwt)
        params: dict[str, str] = {
            "select": "role,content,created_at",
            "user_id": f"eq.{user_id}",
            "channel": f"eq.{ch}",
            "order": "created_at.desc",
            "limit": str(max(1, min(30, limit))),
        }
        if since_iso and isinstance(since_iso, str) and len(since_iso) <= 40:
            cleaned_since = since_iso.strip()
            if re.match(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}", cleaned_since):
                params["created_at"] = f"gte.{cleaned_since}"
        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.get(
                    f"{self.settings.supabase_rest_url}/chat_messages",
                    headers=headers,
                    params=params,
                )
            if resp.status_code < 400 and isinstance(resp.json(), list):
                rows = list(reversed(resp.json()))
                return [
                    {"role": str(r["role"]), "content": str(r["content"])}
                    for r in rows
                    if isinstance(r, dict) and r.get("role") in {"user", "assistant"} and r.get("content")
                ]
        except httpx.HTTPError:
            pass
        return []

    def save_chat_message(
        self,
        *,
        user_id: str,
        role: str,
        content: str,
        channel: str = "web",
        is_summary: bool = False,
        user_jwt: str | None = None,
        from_webhook: bool = False,
    ) -> str | None:
        """Persist a chat message and return its UUID if available."""
        if not self.configured or not user_id or not content.strip():
            return None
        if not user_jwt and not (from_webhook and self.settings.supabase_service_role_key):
            return None
        ch = channel if channel in {"web", "openwa", "telegram"} else "web"
        safe_role = role if role in {"user", "assistant"} else "user"
        headers = self._headers(use_service_role=from_webhook and not user_jwt, user_jwt=user_jwt)
        headers["Prefer"] = "return=representation"
        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.post(
                    f"{self.settings.supabase_rest_url}/chat_messages",
                    headers=headers,
                    json={
                        "user_id": user_id,
                        "channel": ch,
                        "role": safe_role,
                        "content": content.strip()[:4000],
                        "is_summary": bool(is_summary),
                    },
                )
            if resp.status_code < 400 and isinstance(resp.json(), list) and resp.json():
                return str(resp.json()[0].get("id") or "") or None
        except httpx.HTTPError:
            pass
        return None

    def list_today_food_logs(
        self,
        *,
        user_id: str,
        user_jwt: str | None = None,
        from_webhook: bool = False,
        limit: int = 15,
    ) -> list[dict[str, Any]]:
        """Fetch today's (WIB) food logs for user so the assistant knows exact meal details."""
        if not self.configured or not user_id:
            return []
        if not user_jwt and not (from_webhook and self.settings.supabase_service_role_key):
            return []
        headers = self._headers(use_service_role=from_webhook and not user_jwt, user_jwt=user_jwt)
        start_wib = dt.datetime.now(_WIB_TZ).replace(hour=0, minute=0, second=0, microsecond=0)
        start_utc_iso = start_wib.astimezone(dt.timezone.utc).isoformat()
        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.get(
                    f"{self.settings.supabase_rest_url}/food_logs",
                    headers=headers,
                    params={
                        "select": "meal_type,food_name,portion_gram,calories_kcal,protein_g,carbs_g,fat_g,sugar_g,sodium_mg,fiber_g,logged_at",
                        "user_id": f"eq.{user_id}",
                        "logged_at": f"gte.{start_utc_iso}",
                        "order": "logged_at.desc",
                        "limit": str(max(1, min(30, limit))),
                    },
                )
                if resp.status_code == 400:
                    resp = client.get(
                        f"{self.settings.supabase_rest_url}/food_logs",
                        headers=headers,
                        params={
                            "select": "meal_type,food_name,portion_gram,calories_kcal,protein_g,carbs_g,fat_g,logged_at",
                            "user_id": f"eq.{user_id}",
                            "logged_at": f"gte.{start_utc_iso}",
                            "order": "logged_at.desc",
                            "limit": str(max(1, min(30, limit))),
                        },
                    )
            if resp.status_code < 400 and isinstance(resp.json(), list):
                return resp.json()
        except httpx.HTTPError:
            pass
        return []

    def insert_food_log(
        self,
        *,
        user_id: str,
        food_name: str,
        grams: float,
        calories_kcal: float,
        protein_g: float,
        carbs_g: float,
        fat_g: float,
        sugar_g: float = 0.0,
        sodium_mg: float = 0.0,
        fiber_g: float = 0.0,
        meal_type: str = "makan_malam",
        channel: str = "web",
        user_jwt: str | None = None,
        from_webhook: bool = False,
    ) -> bool:
        """Persist a food intake entry logged by the assistant into public.food_logs."""
        if not self.configured or not user_id or not food_name.strip():
            return False
        if not user_jwt and not (from_webhook and self.settings.supabase_service_role_key):
            return False

        mt = meal_type if meal_type in {"sarapan", "makan_siang", "camilan", "makan_malam"} else "makan_malam"
        ch = channel if channel in {"web", "openwa", "telegram", "mcp"} else "web"
        headers = self._headers(use_service_role=from_webhook and not user_jwt, user_jwt=user_jwt)
        base_payload = {
            "user_id": user_id,
            "meal_type": mt,
            "food_name": food_name.strip()[:160],
            "source": "MANUAL",
            "portion_gram": round(max(1.0, float(grams)), 2),
            "calories_kcal": round(max(0.0, float(calories_kcal)), 2),
            "protein_g": round(max(0.0, float(protein_g)), 2),
            "carbs_g": round(max(0.0, float(carbs_g)), 2),
            "fat_g": round(max(0.0, float(fat_g)), 2),
            "channel": ch,
        }
        v2_payload = {
            **base_payload,
            "sugar_g": round(max(0.0, float(sugar_g)), 2),
            "sodium_mg": round(max(0.0, float(sodium_mg))),
            "fiber_g": round(max(0.0, float(fiber_g)), 2),
        }
        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.post(
                    f"{self.settings.supabase_rest_url}/food_logs",
                    headers=headers,
                    json=v2_payload,
                )
                if resp.status_code == 400:
                    resp = client.post(
                        f"{self.settings.supabase_rest_url}/food_logs",
                        headers=headers,
                        json=base_payload,
                    )
            return resp.status_code < 400
        except httpx.HTTPError:
            return False
