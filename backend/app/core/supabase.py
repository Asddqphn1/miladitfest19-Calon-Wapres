"""Factory client Supabase (service role) untuk backend ErgoPulse."""

from __future__ import annotations

from functools import lru_cache

from fastapi import HTTPException, status
from supabase import Client, create_client

from .config import settings


@lru_cache(maxsize=1)
def _build_admin_client() -> Client:
    return create_client(settings.supabase_url, settings.supabase_service_role_key)


def get_admin_client() -> Client:
    """Dependency FastAPI: client Supabase dengan service role key.

    Hanya dipakai setelah JWT pengguna diverifikasi di ``core/auth.py``
    sehingga backend boleh melewati RLS untuk agregasi lintas pengguna.
    """
    if not settings.supabase_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Database belum dikonfigurasi. Lengkapi SUPABASE_URL dan "
                "SUPABASE_SERVICE_ROLE_KEY pada backend/.env lalu restart server."
            ),
        )
    try:
        return _build_admin_client()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Konfigurasi koneksi Supabase tidak valid. Periksa SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY.",
        ) from exc
