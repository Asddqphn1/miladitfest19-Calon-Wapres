"""Endpoint Fitur 4 — Adaptive Ergonomic Timer & Layar Active Break.

POST /api/focus-sessions : simpan log sesi fokus (durasi, persentase postur baik,
jumlah bungkuk, status Active Break, menit peregangan) dan perbarui daily streak
pengguna di profiles.
"""

from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.concurrency import run_in_threadpool
from postgrest.exceptions import APIError
from supabase import Client

from app.core.auth import get_current_user, get_user_client
from app.core.db_errors import DB_DOWN, storage_error
from app.schemas.auth import ErrorResponse
from app.schemas.session import FocusSessionRequest, FocusSessionResponse, StreakInfo
from app.services.streak_service import DEFAULT_STRETCH_MINUTES, next_streak

router = APIRouter(prefix="/api/focus-sessions", tags=["Fokus & Active Break"])

_SESSION_TABLE = "focus_sessions"
_PROFILE_TABLE = "profiles"


def _build_response(row: dict[str, Any], streak: StreakInfo) -> FocusSessionResponse:
    return FocusSessionResponse(
        id=str(row["id"]),
        user_id=str(row["user_id"]),
        duration_min=int(row["duration_min"]),
        good_posture_pct=float(row["good_posture_pct"]),
        slouch_count=int(row["slouch_count"]),
        break_completed=bool(row["break_completed"]),
        stretch_minutes=int(row["stretch_minutes"]),
        created_at=row["created_at"],
        streak=streak,
    )


async def _update_daily_streak(supabase: Client, user_id: str) -> StreakInfo:
    """Perbarui profiles.daily_streak dengan aturan hari berurutan (tanggal UTC)."""
    today = datetime.now(timezone.utc).date()
    try:
        profile = await run_in_threadpool(
            lambda: supabase.table(_PROFILE_TABLE)
            .select("daily_streak, last_active_date")
            .eq("id", user_id)
            .single()
            .execute()
        )
    except APIError as exc:
        raise storage_error(exc) from exc
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=DB_DOWN) from exc

    profile_data = profile.data or {}
    current_streak = int(profile_data.get("daily_streak") or 0)
    last_active_raw = profile_data.get("last_active_date")
    last_active = date.fromisoformat(str(last_active_raw)) if last_active_raw else None
    new_streak, changed = next_streak(current_streak, last_active, today)
    if not changed:
        return StreakInfo(daily_streak=current_streak, last_active_date=last_active, streak_updated=False)

    try:
        updated = await run_in_threadpool(
            lambda: supabase.table(_PROFILE_TABLE)
            .update(
                {
                    "daily_streak": new_streak,
                    "last_active_date": today.isoformat(),
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                }
            )
            .eq("id", user_id)
            .select("daily_streak, last_active_date")
            .single()
            .execute()
        )
    except APIError as exc:
        raise storage_error(exc) from exc
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=DB_DOWN) from exc

    row = updated.data or {}
    return StreakInfo(
        daily_streak=int(row.get("daily_streak", new_streak)),
        last_active_date=row.get("last_active_date"),
        streak_updated=True,
    )



@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=FocusSessionResponse,
    summary="Simpan log sesi fokus & perbarui daily streak",
    description=(
        "Menyimpan satu sesi fokus dari Workspace: durasi duduk (menit), persentase "
        "postur baik, jumlah peringatan membungkuk, status Active Break, dan menit "
        "peregangan (default 3 jika break selesai). Jika break dituntaskan, daily "
        "streak pengguna diperbarui: +1 bila terakhir aktif kemarin, reset ke 1 bila "
        "putus, dan tetap bila sudah aktif hari ini. Dipakai frontend setelah transisi "
        "Timer -> Active Break selesai."
    ),
    responses={
        401: {"model": ErrorResponse, "description": "Token tidak ada, tidak valid, atau kedaluwarsa"},
        404: {"model": ErrorResponse, "description": "Profil pengguna tidak ditemukan di database"},
        422: {"model": ErrorResponse, "description": "Parameter sesi di luar rentang valid"},
        503: {"model": ErrorResponse, "description": "Database belum dikonfigurasi / tidak dapat dihubungi"},
    },
)
async def create_focus_session(
    payload: FocusSessionRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
    supabase: Client = Depends(get_user_client),
) -> FocusSessionResponse:
    stretch_minutes = payload.stretch_minutes
    if stretch_minutes is None:
        stretch_minutes = DEFAULT_STRETCH_MINUTES if payload.break_completed else 0

    # Kolom persis mengikuti docs/schema.md §focus_sessions; id & created_at diisi default DB.
    row = {
        "user_id": current_user["id"],
        "duration_min": payload.duration_min,
        "good_posture_pct": float(payload.good_posture_pct),
        "slouch_count": payload.slouch_count,
        "break_completed": payload.break_completed,
        "stretch_minutes": stretch_minutes,
    }
    try:
        response = await run_in_threadpool(
            lambda: supabase.table(_SESSION_TABLE).insert(row).select("*").single().execute()
        )
    except APIError as exc:
        raise storage_error(exc) from exc
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=DB_DOWN) from exc

    session_row = response.data
    if not session_row:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Gagal menyimpan sesi fokus: database tidak mengembalikan data.",
        )

    streak = StreakInfo(daily_streak=0, last_active_date=None, streak_updated=False)
    if payload.break_completed:
        streak = await _update_daily_streak(supabase, current_user["id"])
    return _build_response(session_row, streak)
