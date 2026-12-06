"""Endpoint Fitur 5 — AI Ergonomic Coach (DeepSeek/Gemini + rule-based fallback).

POST /api/ai-coach : terima ringkasan angka sesi/skrining, coba DeepSeek dulu
(DEEPSEEK_API_KEY), lalu Gemini 2.5 Flash (GEMINI_API_KEY), dan selalu
mengembalikan 3 poin saran (evaluation, desk_fix, recommended_exercise).
Gagal LLM apa pun otomatis jatuh ke rule-based fallback tanpa HTTP 500.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from fastapi.concurrency import run_in_threadpool

from app.core.auth import get_current_user
from app.schemas.auth import ErrorResponse
from app.schemas.coach import CoachRequest, CoachResponse
from app.services.llm_coach import generate_coach_advice, red_flag_gate_response

router = APIRouter(prefix="/api/ai-coach", tags=["AI Coach"])


@router.post(
    "",
    response_model=CoachResponse,
    summary="Saran ergonomi personal (Gemini 2.5 Flash + fallback)",
    description=(
        "Menerima ringkasan angka sesi/skrining (sitting_hours, good_posture_pct, "
        "slouch_count, pain_scale, weekly_met) dan mengembalikan 3 poin saran: "
        "evaluation, desk_fix, recommended_exercise. Dicoba dulu lewat DeepSeek "
        "(DEEPSEEK_API_KEY), lalu Gemini 2.5 Flash (GEMINI_API_KEY); jika API key "
        "kosong, timeout, rate limit, atau respons tidak valid, otomatis memakai "
        "rule-based fallback dengan source=fallback sehingga tidak pernah "
        "mengembalikan HTTP 500."
    ),
    responses={
        401: {"model": ErrorResponse, "description": "Token tidak ada, tidak valid, atau kedaluwarsa"},
        422: {"model": ErrorResponse, "description": "Ringkasan angka di luar rentang valid"},
    },
)
async def get_coach_advice(
    payload: CoachRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> CoachResponse:
    if payload.pain_scale >= 7 or payload.has_red_flag_symptoms:
        return red_flag_gate_response(payload)

    # Endpoint ini tidak mengakses database; JWT hanya untuk proteksi endpoint.
    return await run_in_threadpool(generate_coach_advice, payload)
