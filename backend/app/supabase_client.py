"""Lightweight Supabase REST helper using httpx."""

from __future__ import annotations

import datetime as dt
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
                        "select": "nickname,target_kcal,target_protein_g,allergies,dinner_reminder_time",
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
                            "select": "calories_kcal,protein_g",
                            "user_id": f"eq.{user_id}",
                            "logged_at": f"gte.{start_wib.astimezone(dt.timezone.utc).isoformat()}",
                        },
                    )
                    consumed_kcal = 0.0
                    consumed_pro = 0.0
                    if logs_resp.status_code < 400:
                        log_rows = logs_resp.json()
                        if isinstance(log_rows, list):
                            consumed_kcal = sum(float(r.get("calories_kcal") or 0) for r in log_rows)
                            consumed_pro = sum(float(r.get("protein_g") or 0) for r in log_rows)
                    return {
                        "user_id": user_id,
                        "name": p.get("nickname") or "Anda",
                        "target_kcal": target_kcal,
                        "remaining_kcal": max(0, round(target_kcal - consumed_kcal)),
                        "remaining_protein_g": max(0, round(target_pro - consumed_pro)),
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
                return rows[0] if isinstance(rows, list) and rows else None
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
        # shortcut: requires SUPABASE_SERVICE_ROLE_KEY due to RLS; stores token in encrypted_refresh_token until KMS added
        headers = self._headers(use_service_role=True)
        headers["Prefer"] = "resolution=merge-duplicates"
        payload = {
            "user_id": user_id,
            "provider": "google_calendar",
            "scopes": ["https://www.googleapis.com/auth/calendar.events"],
            "encrypted_refresh_token": refresh_token or access_token,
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
        limit: int = 12,
        from_webhook: bool = False,
    ) -> list[dict[str, Any]]:
        """Fetch latest preferences from public.user_semantic_memories under user JWT or verified webhook."""
        if not self.configured or not user_id:
            return []
        if not user_jwt and not (from_webhook and self.settings.supabase_service_role_key):
            return []

        headers = self._headers(use_service_role=from_webhook and not user_jwt, user_jwt=user_jwt)
        params = {
            "select": "id,memory_type,content,created_at",
            "user_id": f"eq.{user_id}",
            "order": "created_at.desc",
            "limit": str(max(1, min(30, limit))),
        }
        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.get(
                    f"{self.settings.supabase_rest_url}/user_semantic_memories",
                    headers=headers,
                    params=params,
                )
            if resp.status_code < 400:
                rows = resp.json()
                if isinstance(rows, list):
                    return rows
        except httpx.HTTPError:
            pass
        return []

    def save_user_memory(
        self,
        *,
        user_id: str,
        memory_type: str,
        content: str,
        user_jwt: str | None = None,
        from_webhook: bool = False,
    ) -> bool:
        """Persist a learned preference into public.user_semantic_memories."""
        if not self.configured or not user_id or not content.strip():
            return False
        if not user_jwt and not (from_webhook and self.settings.supabase_service_role_key):
            return False

        safe_type = memory_type if memory_type in {"preference", "habit", "dislike"} else "preference"
        headers = self._headers(use_service_role=from_webhook and not user_jwt, user_jwt=user_jwt)
        payload = {
            "user_id": user_id,
            "memory_type": safe_type,
            "content": content.strip()[:400],
        }
        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.post(
                    f"{self.settings.supabase_rest_url}/user_semantic_memories",
                    headers=headers,
                    json=payload,
                )
            return resp.status_code < 400
        except httpx.HTTPError:
            return False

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
        payload = {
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
        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.post(
                    f"{self.settings.supabase_rest_url}/food_logs",
                    headers=headers,
                    json=payload,
                )
            return resp.status_code < 400
        except httpx.HTTPError:
            return False
