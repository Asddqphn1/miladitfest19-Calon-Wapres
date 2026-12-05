"""Logika daily streak — Fitur 4 & 6 (fungsi murni + pembaruan profiles)."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

from fastapi import HTTPException, status
from fastapi.concurrency import run_in_threadpool
from postgrest.exceptions import APIError
from supabase import Client

from app.core.db_errors import DB_DOWN, storage_error
from app.schemas.session import StreakInfo

# Catatan docs/schema.md: stretch_minutes "default 3 jika break selesai".
DEFAULT_STRETCH_MINUTES = 3

_PROFILE_TABLE = "profiles"


def next_streak(
    daily_streak: int,
    last_active_date: date | None,
    today: date,
) -> tuple[int, bool]:
    """Hitung nilai daily_streak berikutnya setelah menyelesaikan Active Break.

    Aturan:
    - last_active_date == today      : sudah aktif hari ini, streak tidak berubah.
    - last_active_date == kemarin    : streak + 1.
    - selainnya (pertama kali/putus): streak mulai dari 1.

    Mengembalikan ``(streak_baru, apakah_berubah)``.
    """
    if last_active_date == today:
        return daily_streak, False
    if last_active_date == today - timedelta(days=1):
        return daily_streak + 1, True
    return 1, True


async def update_daily_streak(supabase: Client, user_id: str) -> tuple[StreakInfo, int]:
    """Perbarui profiles.daily_streak dan kembalikan ``(streak, weekly_met_target)``.

    Dipakai setelah pengguna menuntaskan Active Break (Fitur 4) atau Micro-Exercise
    (Fitur 6), sesuai makna profiles.last_active_date = "tanggal terakhir
    menyelesaikan break/latihan". Aturan hari berurutan memakai tanggal UTC.
    Query berjalan lewat client ter-scoped pengguna sehingga RLS tetap berlaku.
    """
    today = datetime.now(timezone.utc).date()
    try:
        profile = await run_in_threadpool(
            lambda: supabase.table(_PROFILE_TABLE)
            .select("daily_streak, last_active_date, weekly_met_target")
            .eq("id", user_id)
            .single()
            .execute()
        )
    except APIError as exc:
        raise storage_error(exc) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=DB_DOWN
        ) from exc

    profile_data = profile.data or {}
    current_streak = int(profile_data.get("daily_streak") or 0)
    weekly_target = int(profile_data.get("weekly_met_target") or 600)
    last_active_raw = profile_data.get("last_active_date")
    last_active = date.fromisoformat(str(last_active_raw)) if last_active_raw else None
    new_streak, changed = next_streak(current_streak, last_active, today)
    if not changed:
        return (
            StreakInfo(
                daily_streak=current_streak,
                last_active_date=last_active,
                streak_updated=False,
            ),
            weekly_target,
        )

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
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=DB_DOWN
        ) from exc

    row = updated.data or {}
    return (
        StreakInfo(
            daily_streak=int(row.get("daily_streak", new_streak)),
            last_active_date=row.get("last_active_date"),
            streak_updated=True,
        ),
        weekly_target,
    )

