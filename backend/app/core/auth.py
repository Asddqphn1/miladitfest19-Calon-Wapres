"""Verifikasi Supabase JWT dan dependency injection pengguna."""

from __future__ import annotations

from typing import Any

from fastapi import Depends, HTTPException, Request, status
from fastapi.concurrency import run_in_threadpool
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from supabase import Client
from supabase_auth.errors import AuthApiError, AuthInvalidJwtError, AuthSessionMissingError

from .supabase import get_admin_client

bearer_scheme = HTTPBearer(auto_error=False, description="Access token dari Supabase Auth (Bearer)")

_UNAUTHORIZED = {
    "status_code": status.HTTP_401_UNAUTHORIZED,
    "headers": {"WWW-Authenticate": "Bearer"},
}


async def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, Any]:
    """Validasi header ``Authorization: Bearer <JWT Supabase>`` lalu kembalikan identitas pengguna."""
    if credentials is None or not credentials.credentials.strip():
        raise HTTPException(
            detail="Token tidak ditemukan. Sertakan header Authorization: Bearer <access_token>.",
            **_UNAUTHORIZED,
        )

    client_factory = request.app.dependency_overrides.get(get_admin_client, get_admin_client)
    supabase: Client = client_factory()

    try:
        # get_user() memvalidasi token ke Supabase Auth (/auth/v1/user),
        # jadi aman untuk JWT lama (HS256) maupun API key baru (asimetris).
        response = await run_in_threadpool(supabase.auth.get_user, credentials.credentials)
    except (AuthInvalidJwtError, AuthSessionMissingError) as exc:
        raise HTTPException(
            detail="Sesi tidak valid atau token sudah kedaluwarsa. Silakan login kembali.",
            **_UNAUTHORIZED,
        ) from exc
    except AuthApiError as exc:
        if exc.status >= 500:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Layanan autentikasi Supabase sedang bermasalah. Coba beberapa saat lagi.",
            ) from exc
        if exc.status == status.HTTP_429_TOO_MANY_REQUESTS:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Terlalu banyak permintaan autentikasi. Coba beberapa saat lagi.",
            ) from exc
        raise HTTPException(
            detail="Sesi tidak valid atau token sudah kedaluwarsa. Silakan login kembali.",
            **_UNAUTHORIZED,
        ) from exc
    except Exception as exc:  # Supabase tidak dapat dihubungi
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Layanan autentikasi Supabase tidak dapat dihubungi. Coba beberapa saat lagi.",
        ) from exc

    user = getattr(response, "user", response)
    if user is None or not getattr(user, "id", None):
        raise HTTPException(detail="Token tidak valid.", **_UNAUTHORIZED)

    metadata = getattr(user, "user_metadata", None) or {}
    return {
        "id": user.id,
        "email": getattr(user, "email", None),
        "full_name": metadata.get("full_name"),
    }
