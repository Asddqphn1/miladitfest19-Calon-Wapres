"""Endpoint auth fondasi: verifikasi JWT Supabase."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends

from app.core.auth import get_current_user
from app.schemas.auth import CurrentUser, ErrorResponse

router = APIRouter(prefix="/api/auth", tags=["Auth"])


@router.get(
    "/me",
    response_model=CurrentUser,
    summary="Profil pengguna dari JWT Supabase",
    description=(
        "Memvalidasi header `Authorization: Bearer <access_token>` hasil login Supabase "
        "dan mengembalikan identitas pengguna. Dipakai frontend untuk memastikan token yang "
        "disimpan diterima oleh backend."
    ),
    responses={
        401: {"model": ErrorResponse, "description": "Token tidak ada, tidak valid, atau kedaluwarsa"},
        503: {"model": ErrorResponse, "description": "Supabase belum dikonfigurasi / tidak dapat dihubungi"},
    },
)
async def get_me(current_user: dict[str, Any] = Depends(get_current_user)) -> CurrentUser:
    return CurrentUser(**current_user)
