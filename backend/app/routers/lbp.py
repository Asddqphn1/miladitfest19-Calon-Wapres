"""Endpoint Fitur 2 — Skrining Baseline & Kalkulator Risiko LBP.

POST /api/lbp-assessments : hitung skor deterministik, simpan ke Supabase, kembalikan
badge Rendah/Sedang/Tinggi, perbandingan MET vs target WHO, dan 2 rekomendasi latihan.
GET  /api/lbp-assessments/latest : hasil skrining terbaru untuk ringkasan profil pengguna.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.concurrency import run_in_threadpool
from postgrest.exceptions import APIError
from supabase import Client

from app.core.auth import get_current_user, get_user_client
from app.core.db_errors import DB_DOWN, storage_error
from app.schemas.auth import ErrorResponse
from app.schemas.lbp import LbpAssessmentRequest, LbpAssessmentResponse, LbpRiskResult
from app.services.lbp_calc import calculate_lbp_risk

router = APIRouter(prefix="/api/lbp-assessments", tags=["Skrining LBP"])

_TABLE = "lbp_assessments"


def _build_response(row: dict[str, Any], result: LbpRiskResult) -> LbpAssessmentResponse:
    return LbpAssessmentResponse(
        id=str(row["id"]),
        user_id=str(row["user_id"]),
        sitting_hours=float(row["sitting_hours"]),
        reba_score=int(row["reba_score"]),
        ipaq_met=float(row["ipaq_met"]),
        pain_scale=int(row["pain_scale"]),
        risk_level=result.risk_level,
        badge_color=result.badge_color,
        risk_score=result.risk_score,
        is_red_flag=result.is_red_flag,
        has_red_flag_symptoms=result.has_red_flag_symptoms,
        score_breakdown=result.score_breakdown,
        who_comparison=result.who_comparison,
        recommended_exercises=result.recommended_exercises,
        recommendations=result.recommendations,
        created_at=row["created_at"],
    )



@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=LbpAssessmentResponse,
    summary="Hitung & simpan skrining risiko LBP",
    description=(
        "Menghitung skor risiko LBP deterministik dari 4 parameter skrining "
        "(durasi duduk, REBA, IPAQ MET, skala nyeri), menghasilkan badge "
        "Rendah (Hijau) / Sedang (Kuning) / Tinggi (Merah), membandingkan MET "
        "mingguan dengan target WHO (>= 600 MET-menit/minggu), memberi 2 "
        "rekomendasi latihan, lalu menyimpan hasilnya ke tabel lbp_assessments."
    ),
    responses={
        401: {"model": ErrorResponse, "description": "Token tidak ada, tidak valid, atau kedaluwarsa"},
        404: {"model": ErrorResponse, "description": "Profil pengguna tidak ditemukan di database"},
        422: {"model": ErrorResponse, "description": "Parameter skrining di luar rentang valid"},
        503: {"model": ErrorResponse, "description": "Database belum dikonfigurasi / tidak dapat dihubungi"},
    },
)
async def create_lbp_assessment(
    payload: LbpAssessmentRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
    supabase: Client = Depends(get_user_client),
) -> LbpAssessmentResponse:
    result = calculate_lbp_risk(
        sitting_hours=float(payload.sitting_hours),
        reba_score=payload.reba_score,
        ipaq_met=float(payload.ipaq_met),
        pain_scale=payload.pain_scale,
        has_red_flag_symptoms=payload.has_red_flag_symptoms,
    )
    # Kolom persis mengikuti docs/schema.md §lbp_assessments; id & created_at diisi default DB.
    row = {
        "user_id": current_user["id"],
        "sitting_hours": float(payload.sitting_hours),
        "reba_score": payload.reba_score,
        "ipaq_met": float(payload.ipaq_met),
        "pain_scale": payload.pain_scale,
        "risk_level": result.risk_level,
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

    data = response.data
    if not data:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Gagal menyimpan hasil skrining: database tidak mengembalikan data.",
        )
    return _build_response(data, result)


@router.get(
    "/latest",
    response_model=LbpAssessmentResponse,
    summary="Hasil skrining LBP terbaru untuk ringkasan profil",
    description=(
        "Mengembalikan hasil skrining terbaru pemilik token. Skor, badge, perbandingan "
        "WHO, dan rekomendasi dihitung ulang secara deterministik dari nilai tersimpan. "
        "404 jika pengguna belum pernah skrining."
    ),
    responses={
        401: {"model": ErrorResponse, "description": "Token tidak ada, tidak valid, atau kedaluwarsa"},
        404: {"model": ErrorResponse, "description": "Belum ada hasil skrining LBP"},
        503: {"model": ErrorResponse, "description": "Database belum dikonfigurasi / tidak dapat dihubungi"},
    },
)
async def get_latest_lbp_assessment(
    current_user: dict[str, Any] = Depends(get_current_user),
    supabase: Client = Depends(get_user_client),
) -> LbpAssessmentResponse:
    try:
        response = await run_in_threadpool(
            lambda: supabase.table(_TABLE)
            .select("*")
            .eq("user_id", current_user["id"])
            .order("created_at", desc=True)
            .limit(1)
            .execute()
        )
    except APIError as exc:
        raise storage_error(exc) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=DB_DOWN
        ) from exc

    rows = response.data or []
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Belum ada hasil skrining LBP. Lakukan skrining terlebih dahulu.",
        )
    row = rows[0]
    # Deterministik: hasil hitung ulang dari nilai tersimpan = hasil saat POST.
    result = calculate_lbp_risk(
        sitting_hours=float(row["sitting_hours"]),
        reba_score=int(row["reba_score"]),
        ipaq_met=float(row["ipaq_met"]),
        pain_scale=int(row["pain_scale"]),
    )
    return _build_response(row, result)

