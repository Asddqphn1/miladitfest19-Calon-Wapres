"""Terjemahan error PostgREST/Supabase menjadi HTTP response (dipakai lintas router)."""

from __future__ import annotations

from fastapi import HTTPException, status
from postgrest.exceptions import APIError

DB_DOWN = "Layanan database tidak dapat dihubungi. Coba beberapa saat lagi."


def storage_error(exc: APIError) -> HTTPException:
    """Terjemahkan error PostgREST menjadi HTTP status + pesan Indonesia (tanpa 500)."""
    code = str(exc.code or "")
    message = (exc.message or "").lower()
    if code == "23503" or "foreign key" in message:
        return HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=(
                "Profil pengguna tidak ditemukan di database. "
                "Silakan login ulang atau hubungi penyelenggara."
            ),
        )
    if code == "42501" or "row-level security" in message:
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Penyimpanan ditolak kebijakan RLS Supabase. Pastikan Anda login dengan "
                "token yang valid dan kebijakan tabel terkait aktif."
            ),
        )
    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Gagal menyimpan data ke database. Coba beberapa saat lagi.",
    )
