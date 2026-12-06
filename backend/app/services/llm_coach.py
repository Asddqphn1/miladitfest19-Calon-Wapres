"""Integrasi Gemini 2.5 Flash + rule-based fallback — Fitur 5 (AI Ergonomic Coach).

Aturan utama: ``generate_coach_advice`` TIDAK PERNAH melempar exception. Jika SDK
tidak terpasang, API key kosong, timeout, rate limit, atau respons LLM tidak valid,
saran disusun deterministik oleh ``rule_based_fallback`` (source="fallback").
"""

from __future__ import annotations

import json
import logging
import re
from functools import lru_cache

from app.core.config import settings
from app.schemas.coach import CoachRequest, CoachResponse

logger = logging.getLogger("ergopulse")

GEMINI_MODEL = "gemini-2.5-flash"
GEMINI_TIMEOUT_MS = 8000
DEEPSEEK_TIMEOUT_S = 60.0  # relay penjual butuh ~9-30 detik (model reasoning); 30 detik terbukti terlalu mepet
RED_FLAG_LOCKED_EXERCISE = "Terkunci — Segera Periksa ke Dokter / Fisioterapis"

try:  # SDK opsional: tanpa paket ini endpoint tetap hidup via rule-based fallback.
    from google import genai
    from google.genai import types as genai_types
except Exception:  # pragma: no cover - hanya saat google-genai tidak terpasang
    genai = None
    genai_types = None

try:  # httpx ikut terpasang bersama fastapi[standard] (dipakai TestClient).
    import httpx
except Exception:  # pragma: no cover - hanya saat httpx tidak terpasang
    httpx = None

_PROMPT_TEMPLATE = """Anda adalah ErgoCoach, pelatih ergonomi untuk mahasiswa dan pekerja kantoran \
yang bekerja di depan laptop. Analisis ringkasan angka pengguna berikut:
- Durasi duduk harian: {sitting} jam
- Persentase postur baik sesi terakhir: {posture}%
- Jumlah peringatan membungkuk: {slouch} kali
- Skala nyeri punggung bawah: {pain}/10
- Aktivitas fisik mingguan: {met} MET-menit (target WHO minimal 600)

Balas HANYA dengan satu objek JSON valid, tanpa markdown dan tanpa teks lain, \
dalam Bahasa Indonesia yang singkat dan mudah dipahami, dengan bentuk:
{{"evaluation": "<1-2 kalimat evaluasi kondisi dan risiko nyeri punggung bawah>", \
"desk_fix": "<1-2 kalimat perbaikan spesifik stasiun kerja atau postur duduk>", \
"recommended_exercise": "<nama 1 latihan dari katalog Desk Mobility Flow, Lower Back Relief, \
Energizer Cardio Break, atau Core & Spine Stability, beserta durasi dan alasannya>"}}"""


def is_gemini_ready() -> bool:
    """True jika SDK terpasang dan GEMINI_API_KEY terisi."""
    return genai is not None and bool(settings.gemini_api_key)


def is_deepseek_ready() -> bool:
    """True jika DEEPSEEK_API_KEY terisi (endpoint OpenAI-compatible via httpx)."""
    return httpx is not None and bool(settings.deepseek_api_key)


def _build_prompt(payload: CoachRequest) -> str:
    return _PROMPT_TEMPLATE.format(
        sitting=float(payload.sitting_hours),
        posture=float(payload.good_posture_pct),
        slouch=payload.slouch_count,
        pain=payload.pain_scale,
        met=float(payload.weekly_met),
    )


@lru_cache(maxsize=1)
def _build_client():
    """Client Gemini sekali pakai ulang; timeout di level HTTP (milidetik)."""
    if genai is None:
        return None
    return genai.Client(
        api_key=settings.gemini_api_key,
        http_options=genai_types.HttpOptions(timeout=GEMINI_TIMEOUT_MS),
    )


def _call_gemini(prompt: str) -> str:
    """Panggil Gemini 2.5 Flash dan kembalikan teks JSON mentah (bisa melempar exception)."""
    client = _build_client()
    if client is None:
        raise RuntimeError("SDK google-genai tidak tersedia")
    response = client.models.generate_content(
        model=GEMINI_MODEL,
        contents=prompt,
        config=genai_types.GenerateContentConfig(
            response_mime_type="application/json",
            temperature=0.4,
        ),
    )
    text = (response.text or "").strip()
    if not text:
        raise ValueError("Respons Gemini kosong")
    return text


def _call_deepseek(prompt: str) -> str:
    """Panggil endpoint OpenAI-compatible DeepSeek; kembalikan teks JSON mentah (bisa exception)."""
    if httpx is None:
        raise RuntimeError("Paket httpx tidak tersedia")
    response = httpx.post(
        f"{settings.deepseek_base_url}/chat/completions",
        headers={
            "Authorization": f"Bearer {settings.deepseek_api_key}",
            "Content-Type": "application/json",
        },
        json={
            "model": settings.deepseek_model,
            "messages": [{"role": "user", "content": prompt}],
            "temperature": 0.4,
        },
        timeout=DEEPSEEK_TIMEOUT_S,
    )
    response.raise_for_status()
    data = response.json()
    text = str(((data.get("choices") or [{}])[0].get("message") or {}).get("content") or "").strip()
    if not text:
        raise ValueError("Respons DeepSeek kosong")
    return text


def _parse_ai_response(text: str) -> CoachResponse:
    """Validasi teks JSON dari LLM; melempar exception bila tidak layak dipakai."""
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```[a-zA-Z]*\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    data = json.loads(cleaned)
    if not isinstance(data, dict):
        raise ValueError("Respons AI bukan objek JSON")
    result = CoachResponse(
        evaluation=str(data.get("evaluation") or "").strip(),
        desk_fix=str(data.get("desk_fix") or "").strip(),
        recommended_exercise=str(data.get("recommended_exercise") or "").strip(),
        source="ai",
    )
    if not (result.evaluation and result.desk_fix and result.recommended_exercise):
        raise ValueError("Respons AI tidak lengkap")
    return result


def red_flag_gate_response(payload: CoachRequest) -> CoachResponse:
    """Respons keselamatan medis deterministik tanpa memanggil LLM (Red-Flag Safety Gate)."""
    reasons: list[str] = []
    if payload.pain_scale >= 7:
        reasons.append(f"nyeri punggung bawah berat ({payload.pain_scale}/10)")
    if payload.has_red_flag_symptoms:
        reasons.append("gejala saraf (nyeri menjalar ke kaki, kesemutan, atau mati rasa)")
    reason_text = " dan ".join(reasons) if reasons else "indikasi tanda bahaya medis"

    return CoachResponse(
        evaluation=(
            f"Red-Flag Safety Gate Aktif: terdeteksi {reason_text}. "
            "Hentikan peregangan atau latihan fisik mandiri sekarang juga, istirahatkan punggung, "
            "dan segera konsultasikan kondisi Anda ke dokter atau fisioterapis."
        ),
        desk_fix=(
            "Hentikan duduk statis terlalu lama atau posisi membungkuk. Beristirahatlah dalam posisi "
            "nyaman yang menjaga tulang belakang tetap netral dengan sanggahan ringan sambil menunggu "
            "evaluasi dokter atau fisioterapis."
        ),
        recommended_exercise=RED_FLAG_LOCKED_EXERCISE,
        source="red_flag_gate",
    )


def rule_based_fallback(payload: CoachRequest) -> CoachResponse:
    """Saran deterministik Bahasa Indonesia dari angka ringkasan (tanpa LLM)."""
    if payload.pain_scale >= 7 or payload.has_red_flag_symptoms:
        return red_flag_gate_response(payload)

    sitting = float(payload.sitting_hours)
    posture = float(payload.good_posture_pct)
    slouch = payload.slouch_count
    pain = payload.pain_scale
    met = float(payload.weekly_met)

    issues: list[str] = []
    if pain >= 4:
        issues.append(f"nyeri punggung bawah level {pain}/10")
    if posture < 70:
        issues.append(f"postur baik hanya {posture:.0f}% dari sesi")
    if slouch >= 5:
        issues.append(f"{slouch} kali peringatan membungkuk")
    if sitting >= 6:
        issues.append(f"duduk {sitting:.1f} jam per hari")
    if met < 600:
        issues.append(f"aktivitas mingguan {met:.0f} MET-menit (di bawah target WHO 600)")

    if issues:
        evaluation = (
            "Perlu perhatian: " + ", ".join(issues[:3]) + ". "
            "Kombinasi ini meningkatkan risiko Low Back Pain bila dibiarkan tanpa perbaikan."
        )
    else:
        evaluation = (
            f"Kondisi Anda tergolong terjaga: duduk {sitting:.1f} jam/hari, postur baik "
            f"{posture:.0f}%, dan aktivitas {met:.0f} MET-menit/minggu. Pertahankan pola ini."
        )

    if posture < 70 or slouch >= 5:
        desk_fix = (
            "Naikkan monitor sampai mata sejajar sepertiga atas layar, keyboard sejajar siku, "
            "dan sandarkan punggung bawah penuh ke sandaran kursi."
        )
    elif sitting >= 6:
        desk_fix = (
            "Pecah waktu duduk: berdiri atau jalan 2-3 menit setiap 45 menit, dan pastikan "
            "kedua kaki menapak lantai saat bekerja."
        )
    else:
        desk_fix = (
            "Jaga jarak layar sejauh satu lengan, singkirkan bantal yang memaksa punggung "
            "melengkung, dan atur pencahayaan agar tidak menunduk melihat layar."
        )

    if pain >= 4:
        exercise = (
            "Lower Back Relief (10 menit, 3.5 MET) untuk meredakan ketegangan punggung bawah."
        )
    elif posture < 70 or slouch >= 5:
        exercise = (
            "Core & Spine Stability (15 menit, 4.0 MET) untuk memperkuat penopang postur."
        )
    elif met < 600:
        exercise = (
            "Energizer Cardio Break (10 menit, 5.0 MET) untuk mengejar target aktivitas mingguan."
        )
    else:
        exercise = "Desk Mobility Flow (5 menit, 3.0 MET) sebagai pemeliharaan harian."

    return CoachResponse(
        evaluation=evaluation,
        desk_fix=desk_fix,
        recommended_exercise=exercise,
        source="fallback",
    )


def generate_coach_advice(payload: CoachRequest) -> CoachResponse:
    """Selalu mengembalikan saran: Red-Flag Gate -> DeepSeek -> Gemini -> fallback."""
    if payload.pain_scale >= 7 or payload.has_red_flag_symptoms:
        return red_flag_gate_response(payload)

    providers = (
        ("DeepSeek", is_deepseek_ready, _call_deepseek),
        ("Gemini", is_gemini_ready, _call_gemini),
    )
    for label, ready, call in providers:
        if not ready():
            continue
        try:
            return _parse_ai_response(call(_build_prompt(payload)))
        except Exception:
            logger.warning(
                "%s gagal, lanjut ke provider berikutnya.", label, exc_info=True
            )
    return rule_based_fallback(payload)

