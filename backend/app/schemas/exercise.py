"""Kontrak request/response Fitur 6 — Katalog Micro-Exercise & MET Tracker.

Nama field mengikuti docs/schema.md (tabel exercise_logs & profiles).
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.schemas.session import StreakInfo

# Katalog 4 latihan tanpa alat (PRD Fitur 6) — id/nama/durasi/MET sama persis dengan
# frontend/src/utils/lbpValidation.ts (EXERCISE_CATALOG). met_value wajib memenuhi
# CHECK numeric(4,2) > 0 di docs/schema.md.
EXERCISE_CATALOG: dict[str, dict[str, Any]] = {
    "desk-mobility": {"exercise_name": "Desk Mobility Flow", "duration_min": 5, "met_value": 3.0},
    "lower-back-relief": {"exercise_name": "Lower Back Relief", "duration_min": 10, "met_value": 3.5},
    "energizer-cardio": {"exercise_name": "Energizer Cardio Break", "duration_min": 10, "met_value": 5.0},
    "core-spine-stability": {"exercise_name": "Core & Spine Stability", "duration_min": 15, "met_value": 4.0},
}

ExerciseId = Literal["desk-mobility", "lower-back-relief", "energizer-cardio", "core-spine-stability"]


class ExerciseLogRequest(BaseModel):
    """Payload log Micro-Exercise; nama & MET diambil dari katalog oleh backend."""

    exercise_id: ExerciseId = Field(
        ...,
        description="Slug latihan dari katalog 4 micro-exercise (PRD Fitur 6).",
        examples=["lower-back-relief"],
    )
    duration_min: int = Field(
        ...,
        ge=1,
        le=60,
        description="Durasi latihan dalam menit (katalog standar 5-15; Demo Mode boleh lebih singkat).",
        examples=[10],
    )


class WeeklyProgress(BaseModel):
    """Progres target aktivitas mingguan untuk progress bar dashboard."""

    weekly_met: float = Field(description="Total MET-menit 7 hari terakhir (termasuk log ini).")
    weekly_met_target: int = Field(description="Target mingguan dari profiles.weekly_met_target.")
    meets_target: bool = Field(description="True jika weekly_met >= target mingguan.")
    progress_pct: int = Field(description="Progres 0-100 (dibatasi 100) untuk progress bar.")


class ExerciseLogResponse(BaseModel):
    """Baris exercise_logs + progres mingguan + status streak."""

    id: str = Field(description="UUID log latihan.")
    user_id: str = Field(description="UUID pemilik log.")
    exercise_id: str
    exercise_name: str
    duration_min: int
    met_value: float
    met_minutes: float = Field(description="MET x durasi; dihitung otomatis PostgreSQL (kolom GENERATED).")
    created_at: datetime = Field(description="Waktu selesai latihan (UTC).")
    weekly: WeeklyProgress
    streak: StreakInfo
