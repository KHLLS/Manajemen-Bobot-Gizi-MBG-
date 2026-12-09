"""Lightweight Supabase REST helper using httpx."""

from __future__ import annotations

import datetime as dt
import secrets
from typing import Any

import httpx

from .config import Settings, get_settings
from .nutrition import normalize_goal_for_db, search_fallback_catalog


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
        token = user_jwt or api_key
        return {
            "apikey": api_key,
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        }

    def search_nutrition_items(self, query: str, limit: int = 8) -> list[dict[str, Any]]:
        """Query public.nutrition_items via PostgREST ilike and fall back cleanly if unavailable."""
        if not self.configured:
            return search_fallback_catalog(query, limit=limit)

        params: dict[str, str] = {
            "select": "id,source_code,food_name,category,source,kcal_per_100g,protein_g,carbs_g,fat_g,fiber_g",
            "order": "food_name.asc",
            "limit": str(limit),
        }
        cleaned = query.strip()
        if cleaned:
            params["or"] = f"(food_name.ilike.*{cleaned}*,category.ilike.*{cleaned}*)"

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
                    return rows
        except httpx.HTTPError:
            pass
        return search_fallback_catalog(query, limit=limit)

    def create_channel_link_code(
        self,
        *,
        user_id: str,
        channel: str,
        user_jwt: str | None = None,
    ) -> dict[str, Any]:
        """Generate a 6-digit OTP valid for 5 minutes in public.channel_links."""
        code = f"{secrets.randbelow(900000) + 100000}"
        expires_at = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(minutes=5)).isoformat()

        if not self.configured:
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
        headers = self._headers(use_service_role=not bool(user_jwt), user_jwt=user_jwt)
        headers["Prefer"] = "resolution=merge-duplicates,return=representation"
        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.post(
                    f"{self.settings.supabase_rest_url}/channel_links?on_conflict=user_id,channel",
                    headers=headers,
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

    def upsert_user_profile(
        self,
        *,
        user_id: str,
        profile_patch: dict[str, Any],
        user_jwt: str | None = None,
    ) -> bool:
        """Persist user profile updates into public.user_profiles."""
        if not self.configured:
            return False

        row = {"id": user_id, **profile_patch}
        if "goal" in row:
            row["goal"] = normalize_goal_for_db(str(row["goal"]))

        headers = self._headers(use_service_role=not bool(user_jwt), user_jwt=user_jwt)
        headers["Prefer"] = "resolution=merge-duplicates"
        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.post(
                    f"{self.settings.supabase_rest_url}/user_profiles?on_conflict=id",
                    headers=headers,
                    json=row,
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
    ) -> list[dict[str, Any]]:
        """Fetch latest personal preferences and habits from public.user_semantic_memories."""
        if not self.configured or not user_id:
            return []

        headers = self._headers(use_service_role=not bool(user_jwt), user_jwt=user_jwt)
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
    ) -> bool:
        """Persist a learned user preference, habit, or dislike into public.user_semantic_memories."""
        if not self.configured or not user_id or not content.strip():
            return False

        safe_type = memory_type if memory_type in {"preference", "habit", "dislike"} else "preference"
        headers = self._headers(use_service_role=not bool(user_jwt), user_jwt=user_jwt)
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
