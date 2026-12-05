"""Kontrak request/response Fitur 4 — Adaptive Timer & Active Break.

Nama field mengikuti docs/schema.md (tabel focus_sessions & profiles).
"""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, Field


class FocusSessionRequest(BaseModel):
    """Payload log sesi fokus; rentang = constraint CHECK di docs/schema.md."""

    duration_min: int = Field(
        ...,
        ge=0,
        le=1440,
        description="Durasi duduk fokus dalam menit (boleh 0 untuk sesi Demo Mode < 1 menit).",
        examples=[45],
    )
    good_posture_pct: Decimal = Field(
        default=Decimal("100"),
        ge=0,
        le=100,
        max_digits=5,
        decimal_places=2,
        description="Persentase postur tegak selama sesi (0-100).",
        examples=[92.5],
    )
    slouch_count: int = Field(
        default=0,
        ge=0,
        le=100000,
        description="Frekuensi peringatan membungkuk selama sesi.",
        examples=[4],
    )
    break_completed: bool = Field(
        default=False,
        description="True jika pengguna menuntaskan Active Break.",
    )
    stretch_minutes: int | None = Field(
        default=None,
        ge=0,
        le=1440,
        description="Menit peregangan; opsional. Default 3 jika break selesai, 0 jika tidak.",
        examples=[3],
    )


class StreakInfo(BaseModel):
    """Status daily streak setelah sesi disimpan (profiles.daily_streak)."""

    daily_streak: int = Field(description="Jumlah hari berturut-turut aktif.")
    last_active_date: date | None = Field(description="Tanggal terakhir menyelesaikan break (UTC).")
    streak_updated: bool = Field(description="True jika streak bertambah pada permintaan ini.")


class FocusSessionResponse(BaseModel):
    """Baris focus_sessions + status streak terbaru."""

    id: str = Field(description="UUID sesi.")
    user_id: str = Field(description="UUID pemilik sesi.")
    duration_min: int
    good_posture_pct: float
    slouch_count: int
    break_completed: bool
    stretch_minutes: int
    created_at: datetime = Field(description="Waktu selesai sesi (UTC).")
    streak: StreakInfo
