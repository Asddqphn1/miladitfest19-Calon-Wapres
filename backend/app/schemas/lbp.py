"""Kontrak request/response Fitur 2 — Skrining Baseline & Kalkulator Risiko LBP.

Nama field mengikuti docs/schema.md (tabel lbp_assessments) dan tipe FE di
frontend/src/types/index.ts (LbpAssessment / LbpAssessmentRequest).
"""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

RiskLevel = Literal["Rendah", "Sedang", "Tinggi"]
BadgeColor = Literal["Hijau", "Kuning", "Merah"]


class LbpAssessmentRequest(BaseModel):
    """4 parameter skrining; rentang = constraint CHECK di docs/schema.md."""

    sitting_hours: Decimal = Field(
        ...,
        ge=0,
        le=24,
        max_digits=4,
        decimal_places=1,
        description="Durasi duduk harian dalam jam (0-24, satu desimal).",
        examples=[7.5],
    )
    reba_score: int = Field(
        ...,
        ge=1,
        le=15,
        description="Skor postur REBA sederhana (1-15); FE menjumlahkan 3 pertanyaan (3-15).",
        examples=[5],
    )
    ipaq_met: Decimal = Field(
        ...,
        ge=0,
        max_digits=8,
        decimal_places=2,
        description="Aktivitas fisik mingguan awal dalam MET-menit/minggu (>= 0).",
        examples=[300],
    )
    pain_scale: int = Field(
        default=0,
        ge=0,
        le=10,
        description="Skala nyeri punggung bawah 0-10.",
        examples=[2],
    )
    has_red_flag_symptoms: bool = Field(
        default=False,
        description="Gejala bahaya saraf: nyeri menjalar ke kaki, kesemutan, atau mati rasa.",
    )


class ScoreBreakdown(BaseModel):
    """Rincian poin per komponen skor risiko (total maksimum 100)."""

    sitting: int = Field(description="Poin durasi duduk (maks 30).")
    reba: int = Field(description="Poin skor REBA (maks 35).")
    pain: int = Field(description="Poin skala nyeri (maks 25).")
    activity: int = Field(description="Poin aktivitas IPAQ (maks 10).")
    total: int = Field(description="Total skor risiko 0-100.")


class WhoComparison(BaseModel):
    """Perbandingan MET mingguan terhadap target WHO (>= 600 MET-menit/minggu)."""

    weekly_met: float = Field(description="MET-menit/minggu dari skrining.")
    target_met: int = Field(description="Target WHO: 600 MET-menit/minggu.")
    meets_target: bool = Field(description="True jika weekly_met >= target WHO.")
    gap_met: float = Field(description="Selisih terhadap target; negatif berarti kurang.")


class ExerciseRecommendation(BaseModel):
    """Satu rekomendasi latihan (katalog PRD Fitur 6)."""

    exercise_id: str = Field(description="Slug latihan, mis. lower-back-relief.")
    exercise_name: str
    duration_min: int
    met_value: float
    reason: str = Field(description="Alasan rekomendasi dalam Bahasa Indonesia.")


class LbpRiskResult(BaseModel):
    """Hasil kalkulasi deterministik (dipakai ulang oleh POST dan GET latest)."""

    risk_level: RiskLevel
    badge_color: BadgeColor = Field(description="Hijau (Rendah), Kuning (Sedang), Merah (Tinggi).")
    risk_score: int = Field(description="Skor risiko deterministik 0-100.")
    is_red_flag: bool = Field(
        default=False,
        description="True jika pain_scale >= 7 atau has_red_flag_symptoms True.",
    )
    has_red_flag_symptoms: bool = Field(
        default=False,
        description="Status gejala bahaya saraf pada skrining.",
    )
    score_breakdown: ScoreBreakdown
    who_comparison: WhoComparison
    recommended_exercises: list[str] = Field(
        description="2 exercise_id rekomendasi (kontrak FE: LbpAssessment.recommended_exercises)."
    )
    recommendations: list[ExerciseRecommendation] = Field(description="Detail 2 rekomendasi latihan.")


class LbpAssessmentResponse(LbpRiskResult):
    """Baris lbp_assessments + hasil kalkulasi; bentuk flat sesuai kontrak FE."""

    id: str = Field(description="UUID hasil skrining.")
    user_id: str = Field(description="UUID pemilik hasil skrining.")
    sitting_hours: float
    reba_score: int
    ipaq_met: float
    pain_scale: int
    created_at: datetime = Field(description="Waktu skrining tersimpan (UTC).")
