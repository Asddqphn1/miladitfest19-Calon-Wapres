"""Kontrak request/response Fitur 5 — AI Ergonomic Coach."""

from __future__ import annotations

from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field


class CoachRequest(BaseModel):
    """Ringkasan angka sesi/skrining; field opsional memakai nilai netral.

    ``sitting_hours`` wajib (pengikat konteks skrining), sisanya opsional karena
    kartu coach muncul baik setelah skrining LBP maupun setelah sesi fokus.
    """

    sitting_hours: Decimal = Field(
        ...,
        ge=0,
        le=24,
        max_digits=4,
        decimal_places=1,
        description="Durasi duduk harian (jam, 0-24).",
        examples=[7.5],
    )
    good_posture_pct: Decimal = Field(
        default=Decimal("100"),
        ge=0,
        le=100,
        max_digits=5,
        decimal_places=2,
        description="Persentase postur baik sesi terakhir (0-100); default 100 saat belum ada sesi kamera.",
        examples=[92.5],
    )
    slouch_count: int = Field(
        default=0,
        ge=0,
        le=100000,
        description="Jumlah peringatan membungkuk sesi terakhir.",
        examples=[4],
    )
    pain_scale: int = Field(
        default=0,
        ge=0,
        le=10,
        description="Skala nyeri punggung bawah 0-10.",
        examples=[2],
    )
    weekly_met: Decimal = Field(
        default=Decimal("0"),
        ge=0,
        max_digits=8,
        decimal_places=2,
        description="Aktivitas fisik mingguan (MET-menit/minggu); target WHO >= 600.",
        examples=[450],
    )
    has_red_flag_symptoms: bool = Field(
        default=False,
        description="Tanda bahaya saraf: nyeri menjalar ke kaki, kesemutan, atau mati rasa.",
    )


class CoachResponse(BaseModel):
    """3 poin saran + sumbernya (PRD Fitur 5)."""

    evaluation: str = Field(description="Evaluasi kondisi/risiko LBP pengguna.")
    desk_fix: str = Field(description="Perbaikan spesifik stasiun kerja/postur duduk.")
    recommended_exercise: str = Field(description="Rekomendasi latihan dari katalog ErgoPulse.")
    source: Literal["ai", "fallback", "red_flag_gate"] = Field(
        description=(
            "ai = dihasilkan LLM; fallback = rule-based lokal saat LLM tidak tersedia; "
            "red_flag_gate = respons keselamatan medis tanpa memanggil LLM."
        )
    )
