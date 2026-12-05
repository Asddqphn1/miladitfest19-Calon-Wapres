"""Endpoint Fitur 7 — Peer-Support & Streak Leaderboard.

POST /api/groups                     : buat grup (kode 6 karakter unik) + pembuat
                                       otomatis jadi anggota pertama.
POST /api/groups/join                : gabung grup via kode undangan (404 jika
                                       salah); 1 user = 1 grup aktif sehingga
                                       join ke grup lain memindahkan keanggotaan.
GET  /api/groups/{code}/leaderboard  : papan peringkat mingguan anggota grup
                                       (MET 7 hari terakhir, lalu menit peregangan,
                                       lalu daily streak) dari weekly_leaderboard_view.

Seluruh endpoint terproteksi JWT Supabase dan memakai client service-role
(setelah verifikasi JWT) sesuai docs/schema.md §4.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from supabase import Client

from app.core.auth import get_current_user
from app.core.supabase import get_admin_client
from app.schemas.auth import ErrorResponse
from app.schemas.group import (
    GroupCreateRequest,
    GroupCreatedResponse,
    GroupSummary,
    JoinGroupRequest,
    JoinGroupResponse,
    LeaderboardResponse,
)
from app.services.group_service import (
    create_group,
    find_group_by_code,
    get_leaderboard,
    is_valid_invite_code,
    join_group,
)

router = APIRouter(prefix="/api/groups", tags=["Grup & Leaderboard"])

_CODE_INVALID = "Kode grup harus 6 karakter kombinasi huruf kapital dan angka."
_CODE_NOT_FOUND = "Kode grup tidak ditemukan. Periksa kembali kode undangan Anda."


def _require_code_format(code: str) -> str:
    """Normalisasi + validasi format kode; 422 bila bukan 6 karakter A-Z0-9."""
    normalized = code.strip().upper()
    if not is_valid_invite_code(normalized):
        raise HTTPException(status_code=422, detail=_CODE_INVALID)
    return normalized


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=GroupCreatedResponse,
    summary="Buat grup Peer-Support baru",
    description=(
        "Membuat grup dengan kode undangan 6 karakter unik (mis. ERG94X) dan "
        "langsung memasukkan pembuat sebagai anggota pertama. Kode memakai A-Z0-9 "
        "tanpa karakter ambigu (0/O, 1/I) agar mudah dibagikan."
    ),
    responses={
        401: {"model": ErrorResponse, "description": "Token tidak ada, tidak valid, atau kedaluwarsa"},
        422: {"model": ErrorResponse, "description": "Nama grup tidak valid (2-80 karakter)"},
        503: {"model": ErrorResponse, "description": "Database belum dikonfigurasi / tidak dapat dihubungi"},
    },
)
async def create_new_group(
    payload: GroupCreateRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
    supabase: Client = Depends(get_admin_client),
) -> GroupCreatedResponse:
    group_row, member_count = await create_group(supabase, payload.name, current_user["id"])
    return GroupCreatedResponse(
        id=str(group_row["id"]),
        name=str(group_row["name"]),
        invite_code=str(group_row["invite_code"]),
        created_at=group_row["created_at"],
        member_count=member_count,
    )


@router.post(
    "/join",
    response_model=JoinGroupResponse,
    summary="Gabung grup via kode undangan",
    description=(
        "Validasi kode undangan lalu memasukkan pengguna sebagai anggota grup "
        "(404 jika kode tidak ditemukan). Karena 1 pengguna hanya boleh tergabung "
        "di 1 grup aktif, pengguna yang sudah berada di grup lain akan dipindah: "
        "keanggotaan lama dihapus lalu dibuat baru di grup ini."
    ),
    responses={
        400: {"model": ErrorResponse, "description": "Pengguna sudah tergabung di grup ini"},
        401: {"model": ErrorResponse, "description": "Token tidak ada, tidak valid, atau kedaluwarsa"},
        404: {"model": ErrorResponse, "description": "Kode grup tidak ditemukan"},
        422: {"model": ErrorResponse, "description": "Format kode undangan tidak valid"},
        503: {"model": ErrorResponse, "description": "Database belum dikonfigurasi / tidak dapat dihubungi"},
    },
)
async def join_existing_group(
    payload: JoinGroupRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
    supabase: Client = Depends(get_admin_client),
) -> JoinGroupResponse:
    if not is_valid_invite_code(payload.invite_code):
        raise HTTPException(status_code=422, detail=_CODE_INVALID)
    group_row, member_count, switched = await join_group(
        supabase, current_user["id"], payload.invite_code
    )
    return JoinGroupResponse(
        group_id=str(group_row["id"]),
        group_name=str(group_row["name"]),
        invite_code=str(group_row["invite_code"]),
        member_count=member_count,
        switched=switched,
    )


@router.get(
    "/{code}/leaderboard",
    response_model=LeaderboardResponse,
    summary="Papan peringkat mingguan grup",
    description=(
        "Mengambil papan peringkat mingguan (7 hari terakhir) seluruh anggota grup "
        "berdasarkan kode undangan. Diurutkan weekly_met DESC, lalu weekly_stretch_min "
        "DESC, lalu daily_streak DESC sesuai view weekly_leaderboard_view. Field rank "
        "dimulai dari 1 untuk penanda 3 besar di frontend."
    ),
    responses={
        401: {"model": ErrorResponse, "description": "Token tidak ada, tidak valid, atau kedaluwarsa"},
        404: {"model": ErrorResponse, "description": "Kode grup tidak ditemukan"},
        422: {"model": ErrorResponse, "description": "Format kode grup tidak valid"},
        503: {"model": ErrorResponse, "description": "Database belum dikonfigurasi / tidak dapat dihubungi"},
    },
)
async def get_group_leaderboard(
    code: str,
    current_user: dict[str, Any] = Depends(get_current_user),
    supabase: Client = Depends(get_admin_client),
) -> LeaderboardResponse:
    normalized = _require_code_format(code)
    group_row = await find_group_by_code(supabase, normalized)
    if group_row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=_CODE_NOT_FOUND)
    entries = await get_leaderboard(supabase, group_row)
    return LeaderboardResponse(
        group=GroupSummary(
            id=str(group_row["id"]),
            name=str(group_row["name"]),
            invite_code=str(group_row["invite_code"]),
            created_at=group_row["created_at"],
        ),
        total_members=len(entries),
        generated_at=datetime.now(timezone.utc),
        entries=entries,
    )
