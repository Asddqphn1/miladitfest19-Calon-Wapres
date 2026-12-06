"""Kalkulator risiko LBP deterministik — Fitur 2 (fungsi murni, mudah diuji).

Skor risiko 0-100 dari 4 parameter skrining (bobot tetap):
- Durasi duduk (maks 30)   : >=8 jam = 30, >=6 = 20, >=4 = 10, <4 = 0
- Skor REBA (maks 35)      : >=11 = 35, 8-10 = 25, 4-7 = 15, 1-3 = 0
- Skala nyeri (maks 25)    : >=7 = 25, 4-6 = 15, 1-3 = 5, 0 = 0
- Aktivitas IPAQ (maks 10) : <300 = 10, 300-599 = 5, >=600 = 0 (target WHO tercapai)

Badge: skor >= 60 "Tinggi" (Merah), >= 30 "Sedang" (Kuning), selainnya "Rendah" (Hijau).
Target WHO: >= 600 MET-menit/minggu (default profiles.weekly_met_target di docs/schema.md).
"""

from __future__ import annotations

from app.schemas.lbp import (
    ExerciseRecommendation,
    LbpRiskResult,
    ScoreBreakdown,
    WhoComparison,
)

WHO_MET_TARGET = 600

# Katalog 4 latihan PRD Fitur 6 — id/nama/durasi/MET sama persis dengan
# frontend/src/utils/lbpValidation.ts (EXERCISE_CATALOG) agar tombol pintasan FE cocok.
_EXERCISES: dict[str, ExerciseRecommendation] = {
    "desk-mobility": ExerciseRecommendation(
        exercise_id="desk-mobility",
        exercise_name="Desk Mobility Flow",
        duration_min=5,
        met_value=3.0,
        reason="Melancarkan sirkulasi dan meredakan kekakuan akibat duduk lama.",
    ),
    "lower-back-relief": ExerciseRecommendation(
        exercise_id="lower-back-relief",
        exercise_name="Lower Back Relief",
        duration_min=10,
        met_value=3.5,
        reason="Meredakan ketegangan otot punggung bawah.",
    ),
    "energizer-cardio": ExerciseRecommendation(
        exercise_id="energizer-cardio",
        exercise_name="Energizer Cardio Break",
        duration_min=10,
        met_value=5.0,
        reason="Menambah aktivitas kardio agar target MET mingguan tercapai.",
    ),
    "core-spine-stability": ExerciseRecommendation(
        exercise_id="core-spine-stability",
        exercise_name="Core & Spine Stability",
        duration_min=15,
        met_value=4.0,
        reason="Memperkuat otot inti sebagai penopang tulang belakang.",
    ),
}

# Urutan rekomendasi per tingkat risiko — sama dengan fallback FE (RECOMMENDATION_BY_RISK).
_RECOMMENDATION_BY_RISK: dict[str, list[str]] = {
    "Rendah": ["desk-mobility", "energizer-cardio"],
    "Sedang": ["lower-back-relief", "desk-mobility"],
    "Tinggi": ["lower-back-relief", "core-spine-stability"],
}

_BADGE_BY_RISK: dict[str, str] = {"Rendah": "Hijau", "Sedang": "Kuning", "Tinggi": "Merah"}


def _sitting_points(hours: float) -> int:
    if hours >= 8:
        return 30
    if hours >= 6:
        return 20
    if hours >= 4:
        return 10
    return 0


def _reba_points(score: int) -> int:
    if score >= 11:
        return 35
    if score >= 8:
        return 25
    if score >= 4:
        return 15
    return 0


def _pain_points(scale: int) -> int:
    if scale >= 7:
        return 25
    if scale >= 4:
        return 15
    if scale >= 1:
        return 5
    return 0


def _activity_points(ipaq_met: float) -> int:
    if ipaq_met < 300:
        return 10
    if ipaq_met < WHO_MET_TARGET:
        return 5
    return 0


def calculate_lbp_risk(
    sitting_hours: float,
    reba_score: int,
    ipaq_met: float,
    pain_scale: int,
    has_red_flag_symptoms: bool = False,
) -> LbpRiskResult:
    """Hitung skor risiko LBP deterministik dari 4 parameter skrining + Red-Flag Gate.

    Input sama selalu menghasilkan output sama, sehingga hasil yang tersimpan
    bisa dihitung ulang untuk GET /api/lbp-assessments/latest.
    """
    sitting = _sitting_points(sitting_hours)
    reba = _reba_points(reba_score)
    pain = _pain_points(pain_scale)
    activity = _activity_points(ipaq_met)
    total = sitting + reba + pain + activity

    is_red_flag = (pain_scale >= 7) or bool(has_red_flag_symptoms)

    if is_red_flag:
        risk_level = "Tinggi"
        recommendations: list[ExerciseRecommendation] = []
    else:
        if total >= 60:
            risk_level = "Tinggi"
        elif total >= 30:
            risk_level = "Sedang"
        else:
            risk_level = "Rendah"

        recommendations = [
            _EXERCISES[exercise_id] for exercise_id in _RECOMMENDATION_BY_RISK[risk_level]
        ]

    weekly_met = round(float(ipaq_met), 2)

    return LbpRiskResult(
        risk_level=risk_level,
        badge_color=_BADGE_BY_RISK[risk_level],
        risk_score=total,
        is_red_flag=is_red_flag,
        has_red_flag_symptoms=bool(has_red_flag_symptoms),
        score_breakdown=ScoreBreakdown(sitting=sitting, reba=reba, pain=pain, activity=activity, total=total),
        who_comparison=WhoComparison(
            weekly_met=weekly_met,
            target_met=WHO_MET_TARGET,
            meets_target=weekly_met >= WHO_MET_TARGET,
            gap_met=round(weekly_met - WHO_MET_TARGET, 2),
        ),
        recommended_exercises=[rec.exercise_id for rec in recommendations],
        recommendations=recommendations,
    )
