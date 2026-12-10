"""JWT authentication, admin role check, and sliding-window rate limiting."""

from __future__ import annotations

import hashlib
import threading
import time
from collections import defaultdict, deque
from dataclasses import dataclass

import httpx
from fastapi import Depends, Header, HTTPException

from .config import Settings, get_settings

_AUTH_CACHE: dict[str, tuple[float, str, str | None]] = {}
_RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)
_LOCK = threading.Lock()


@dataclass(frozen=True)
class AuthenticatedUser:
    user_id: str
    email: str | None
    jwt: str


def extract_bearer_token(authorization: str | None) -> str | None:
    if authorization and authorization.lower().startswith("bearer "):
        return authorization.split(" ", 1)[1].strip() or None
    return None


def _verify_supabase_jwt(token: str, cfg: Settings) -> tuple[str, str | None]:
    if not cfg.supabase_url or not cfg.supabase_anon_key:
        raise HTTPException(status_code=503, detail="Layanan autentikasi belum dikonfigurasi.")

    digest = hashlib.sha256(token.encode("utf-8")).hexdigest()
    now = time.monotonic()
    with _LOCK:
        cached = _AUTH_CACHE.get(digest)
        if cached and cached[0] > now:
            return cached[1], cached[2]

    try:
        with httpx.Client(timeout=8.0) as client:
            resp = client.get(
                f"{cfg.supabase_url.rstrip('/')}/auth/v1/user",
                headers={
                    "apikey": cfg.supabase_anon_key,
                    "Authorization": f"Bearer {token}",
                },
            )
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=503, detail="Gagal menghubungi layanan autentikasi.") from exc

    if resp.status_code >= 400:
        raise HTTPException(status_code=401, detail="Sesi login tidak valid atau kedaluwarsa.")

    data = resp.json()
    uid = str(data.get("id") or "").strip()
    if not uid:
        raise HTTPException(status_code=401, detail="Token pengguna tidak valid.")
    email = str(data.get("email") or "").strip() or None

    with _LOCK:
        if len(_AUTH_CACHE) > 512:
            _AUTH_CACHE.clear()
        _AUTH_CACHE[digest] = (now + 60.0, uid, email)
    return uid, email


def require_user(authorization: str | None = Header(default=None)) -> AuthenticatedUser:
    """Validate Bearer JWT via Supabase Auth and return the verified principal."""
    token = extract_bearer_token(authorization)
    if not token:
        raise HTTPException(status_code=401, detail="Login diperlukan untuk mengakses fitur ini.")
    uid, email = _verify_supabase_jwt(token, get_settings())
    return AuthenticatedUser(user_id=uid, email=email, jwt=token)


def require_admin(user: AuthenticatedUser = Depends(require_user)) -> AuthenticatedUser:
    """Verify the authenticated user holds admin role in public.user_profiles."""
    cfg = get_settings()
    try:
        with httpx.Client(timeout=8.0) as client:
            resp = client.get(
                f"{cfg.supabase_rest_url}/user_profiles",
                headers={
                    "apikey": cfg.supabase_anon_key,
                    "Authorization": f"Bearer {user.jwt}",
                },
                params={"select": "role", "id": f"eq.{user.user_id}", "limit": "1"},
            )
        rows = resp.json() if resp.status_code < 400 else []
    except (httpx.HTTPError, ValueError) as exc:
        raise HTTPException(status_code=503, detail="Gagal memverifikasi izin admin.") from exc

    if not isinstance(rows, list) or not rows or rows[0].get("role") != "admin":
        raise HTTPException(status_code=403, detail="Akses khusus administrator.")
    return user


def check_rate_limit(key: str, *, max_requests: int = 30, window_s: int = 60) -> None:
    """Enforce a lightweight per-user sliding-window rate limit."""
    now = time.monotonic()
    with _LOCK:
        bucket = _RATE_BUCKETS[key]
        while bucket and bucket[0] <= now - window_s:
            bucket.popleft()
        if len(bucket) >= max_requests:
            raise HTTPException(status_code=429, detail="Terlalu banyak permintaan. Coba lagi sebentar.")
        bucket.append(now)
