"""Endpoint Fitur 6 — Katalog Micro-Exercise & GPAQ/IPAQ MET Tracker.

POST /api/exercise-logs : simpan log latihan (nama & MET diambil dari katalog),
biarkan PostgreSQL menghitung met_minutes (kolom GENERATED), perbarui daily
streak, dan kembalikan progres MET 7 hari terakhir untuk progress bar dashboard.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.concurrency import run_in_threadpool
from postgrest.exceptions import APIError
from supabase import Client

from app.core.auth import get_current_user, get_user_client
from app.core.db_errors import DB_DOWN, storage_error
from app.schemas.auth import ErrorResponse
from app.schemas.exercise import (
    EXERCISE_CATALOG,
    ExerciseLogRequest,
    ExerciseLogResponse,
    WeeklyProgress,
)
from app.schemas.session import StreakInfo
from app.services.streak_service import update_daily_streak

router = APIRouter(prefix="/api/exercise-logs", tags=["Micro-Exercise"])

_TABLE = "exercise_logs"
_WEEKLY_WINDOW_DAYS = 7


def _build_response(
    row: dict[str, Any],
    weekly: WeeklyProgress,
    streak: StreakInfo,
) -> ExerciseLogResponse:
    return ExerciseLogResponse(
        id=str(row["id"]),
        user_id=str(row["user_id"]),
        exercise_id=str(row["exercise_id"]),
        exercise_name=str(row["exercise_name"]),
        duration_min=int(row["duration_min"]),
        met_value=float(row["met_value"]),
        met_minutes=float(row["met_minutes"]),
        created_at=row["created_at"],
        weekly=weekly,
        streak=streak,
    )


async def _weekly_progress(supabase: Client, user_id: str, target: int) -> WeeklyProgress:
    """Total MET-menit 7 hari terakhir (jendela sama dengan weekly_leaderboard_view)."""
    cutoff = (datetime.now(timezone.utc) - timedelta(days=_WEEKLY_WINDOW_DAYS)).isoformat()
    try:
        rows = await run_in_threadpool(
            lambda: supabase.table(_TABLE)
            .select("met_minutes")
            .eq("user_id", user_id)
            .gte("created_at", cutoff)
            .execute()
        )
    except APIError as exc:
        raise storage_error(exc) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=DB_DOWN
        ) from exc

    total = sum(float(r.get("met_minutes") or 0) for r in (rows.data or []))
    return WeeklyProgress(
        weekly_met=round(total, 2),
        weekly_met_target=target,
        meets_target=total >= target,
        progress_pct=min(100, round(total / target * 100)) if target > 0 else 100,
    )


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=ExerciseLogResponse,
    summary="Simpan log Micro-Exercise & perbarui progres MET mingguan",
    description=(
        "Menyimpan satu log latihan dari katalog 4 micro-exercise (exercise_id + "
        "duration_min). Nama latihan dan nilai MET diambil dari katalog, lalu "
        "PostgreSQL menghitung met_minutes = MET x durasi lewat kolom GENERATED. "
        "Latihan selesai dihitung sebagai hari aktif (daily streak diperbarui) dan "
        "respons memuat total MET 7 hari terakhir dibanding target mingguan pengguna "
        "(profiles.weekly_met_target) untuk progress bar dashboard."
    ),
    responses={
        401: {"model": ErrorResponse, "description": "Token tidak ada, tidak valid, atau kedaluwarsa"},
        404: {"model": ErrorResponse, "description": "Profil pengguna tidak ditemukan di database"},
        422: {"model": ErrorResponse, "description": "exercise_id/duration di luar katalog atau rentang valid"},
        503: {"model": ErrorResponse, "description": "Database belum dikonfigurasi / tidak dapat dihubungi"},
    },
)
async def create_exercise_log(
    payload: ExerciseLogRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
    supabase: Client = Depends(get_user_client),
) -> ExerciseLogResponse:
    entry = EXERCISE_CATALOG[payload.exercise_id]
    row = {
        "user_id": current_user["id"],
        "exercise_id": payload.exercise_id,
        "exercise_name": entry["exercise_name"],
        "duration_min": payload.duration_min,
        "met_value": entry["met_value"],
    }
    try:
        response = await run_in_threadpool(
            lambda: supabase.table(_TABLE).insert(row).select("*").single().execute()
        )
    except APIError as exc:
        raise storage_error(exc) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=DB_DOWN
        ) from exc

    log_row = response.data
    if not log_row:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Gagal menyimpan log latihan: database tidak mengembalikan data.",
        )

    # Latihan selesai dihitung sebagai hari aktif (profiles.last_active_date).
    streak, weekly_target = await update_daily_streak(supabase, current_user["id"])
    weekly = await _weekly_progress(supabase, current_user["id"], weekly_target)
    return _build_response(log_row, weekly, streak)
