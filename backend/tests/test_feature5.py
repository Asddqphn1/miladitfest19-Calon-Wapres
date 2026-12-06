"""Self-check Fitur 5 (AI Ergonomic Coach + rule-based fallback).

Jalankan salah satu:
    python -m pytest tests/test_feature5.py -q
    python tests/test_feature5.py
"""

from __future__ import annotations

import os
import sys
from contextlib import contextmanager
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

# Nilai dummy agar dependency Supabase lolos konfigurasi tanpa memanggil jaringan.
os.environ.setdefault("SUPABASE_URL", "https://dummy-project.supabase.co")
os.environ.setdefault("SUPABASE_SERVICE_ROLE_KEY", "dummy-service-role-key")
os.environ.setdefault("CORS_ORIGINS", "http://localhost:5173")
# Paksa mode fallback saat pengujian (tidak memanggil Gemini sungguhan).
os.environ.pop("GEMINI_API_KEY", None)

from fastapi.testclient import TestClient  # noqa: E402

from app.core.auth import get_admin_client  # noqa: E402
from app.core.config import settings  # noqa: E402
from app.main import app  # noqa: E402
from app.schemas.coach import CoachRequest  # noqa: E402
from app.services import llm_coach  # noqa: E402

client = TestClient(app)

USER_ID = "11111111-1111-1111-1111-111111111111"
AUTH_HEADERS = {"Authorization": "Bearer test-token"}
VALID_BODY = {
    "sitting_hours": 7.5,
    "good_posture_pct": 65.0,
    "slouch_count": 6,
    "pain_scale": 2,
    "weekly_met": 450,
}


class _FakeAuth:
    def __init__(self, handler):
        self._handler = handler

    def get_user(self, jwt: str):
        return self._handler(jwt)


class _FakeAdminClient:
    def __init__(self, handler):
        self.auth = _FakeAuth(handler)


@contextmanager
def _authenticated():
    """Override verifikasi JWT: token apa pun dianggap pengguna demo."""

    def _ok_user(_jwt: str):
        user = SimpleNamespace(
            id=USER_ID,
            email="demo@ergopulse.id",
            user_metadata={"full_name": "Demo User"},
        )
        return SimpleNamespace(user=user)

    app.dependency_overrides[get_admin_client] = lambda: _FakeAdminClient(_ok_user)
    try:
        yield
    finally:
        app.dependency_overrides.clear()


@contextmanager
def _gemini_key(value: str):
    original = settings.gemini_api_key
    # DeepSeek ikut dimatikan agar test isolasi jalur Gemini/fallback tetap deterministik.
    original_ds = settings.deepseek_api_key
    settings.gemini_api_key = value
    settings.deepseek_api_key = ""
    try:
        yield
    finally:
        settings.gemini_api_key = original
        settings.deepseek_api_key = original_ds


@contextmanager
def _deepseek_key(value: str):
    original = settings.deepseek_api_key
    original_gemini = settings.gemini_api_key
    settings.deepseek_api_key = value
    settings.gemini_api_key = ""
    try:
        yield
    finally:
        settings.deepseek_api_key = original
        settings.gemini_api_key = original_gemini


@contextmanager
def _mock_deepseek_call(handler):
    original = llm_coach._call_deepseek
    llm_coach._call_deepseek = handler
    try:
        yield
    finally:
        llm_coach._call_deepseek = original


@contextmanager
def _both_keys(value: str):
    """Aktifkan DeepSeek dan Gemini sekaligus (untuk test rantai fallback)."""
    original_ds = settings.deepseek_api_key
    original_g = settings.gemini_api_key
    settings.deepseek_api_key = value
    settings.gemini_api_key = value
    try:
        yield
    finally:
        settings.deepseek_api_key = original_ds
        settings.gemini_api_key = original_g


@contextmanager
def _mock_gemini_call(handler):
    original = llm_coach._call_gemini
    llm_coach._call_gemini = handler
    try:
        yield
    finally:
        llm_coach._call_gemini = original


def _payload(**overrides) -> CoachRequest:
    values = {
        "sitting_hours": Decimal("7.5"),
        "good_posture_pct": Decimal("65"),
        "slouch_count": 6,
        "pain_scale": 2,
        "weekly_met": Decimal("450"),
    }
    values.update(overrides)
    return CoachRequest(**values)


# ============================ Unit: service LLM ============================


def test_fallback_is_deterministic():
    assert llm_coach.rule_based_fallback(_payload()) == llm_coach.rule_based_fallback(_payload())


def test_fallback_source_is_fallback():
    assert llm_coach.rule_based_fallback(_payload()).source == "fallback"


def test_fallback_high_pain_recommends_lower_back_relief():
    result = llm_coach.rule_based_fallback(_payload(pain_scale=5))
    assert "Lower Back Relief" in result.recommended_exercise
    assert "nyeri punggung bawah level 5/10" in result.evaluation


def test_generate_red_flag_bypasses_llm_on_pain_7_plus():
    def _must_not_run(_prompt: str):
        raise AssertionError("LLM tidak boleh dipanggil saat Red-Flag Gate aktif")

    with _both_keys("dummy-key"), _mock_deepseek_call(_must_not_run), _mock_gemini_call(_must_not_run):
        result = llm_coach.generate_coach_advice(_payload(pain_scale=7))

    assert result.source == "red_flag_gate"
    assert result.recommended_exercise == "Terkunci — Segera Periksa ke Dokter / Fisioterapis"
    assert "dokter" in result.evaluation.lower()


def test_generate_red_flag_bypasses_llm_on_symptoms():
    def _must_not_run(_prompt: str):
        raise AssertionError("LLM tidak boleh dipanggil saat Red-Flag symptoms aktif")

    with _both_keys("dummy-key"), _mock_deepseek_call(_must_not_run), _mock_gemini_call(_must_not_run):
        result = llm_coach.generate_coach_advice(_payload(pain_scale=1, has_red_flag_symptoms=True))

    assert result.source == "red_flag_gate"
    assert result.recommended_exercise == "Terkunci — Segera Periksa ke Dokter / Fisioterapis"


def test_fallback_bad_posture_recommends_core_stability():
    result = llm_coach.rule_based_fallback(
        _payload(good_posture_pct=Decimal("55"), slouch_count=7)
    )
    assert "Core & Spine Stability" in result.recommended_exercise
    assert "postur baik hanya 55%" in result.evaluation
    assert "desk_fix" and result.desk_fix  # selalu ada saran meja kerja


def test_fallback_low_met_recommends_energizer():
    result = llm_coach.rule_based_fallback(
        _payload(
            good_posture_pct=Decimal("95"),
            slouch_count=0,
            pain_scale=0,
            weekly_met=Decimal("300"),
        )
    )
    assert "Energizer Cardio Break" in result.recommended_exercise
    assert "target WHO 600" in result.evaluation


def test_fallback_healthy_recommends_desk_mobility():
    result = llm_coach.rule_based_fallback(
        _payload(
            sitting_hours=Decimal("4"),
            good_posture_pct=Decimal("95"),
            slouch_count=0,
            pain_scale=0,
            weekly_met=Decimal("900"),
        )
    )
    assert "Desk Mobility Flow" in result.recommended_exercise
    assert "tergolong terjaga" in result.evaluation


def test_fallback_mentions_sitting_hours():
    result = llm_coach.rule_based_fallback(_payload(sitting_hours=Decimal("8.5")))
    assert "8.5 jam" in result.evaluation


def test_parse_ai_response_valid_json():
    text = '{"evaluation": "E", "desk_fix": "D", "recommended_exercise": "R"}'
    result = llm_coach._parse_ai_response(text)
    assert result.source == "ai"
    assert result.evaluation == "E"
    assert result.desk_fix == "D"
    assert result.recommended_exercise == "R"


def test_parse_ai_response_strips_markdown_fence():
    text = '```json\n{"evaluation": "E", "desk_fix": "D", "recommended_exercise": "R"}\n```'
    result = llm_coach._parse_ai_response(text)
    assert result.source == "ai"
    assert result.desk_fix == "D"


def test_parse_ai_response_rejects_incomplete():
    text = '{"evaluation": "E", "desk_fix": "D"}'
    try:
        llm_coach._parse_ai_response(text)
    except ValueError:
        pass
    else:
        raise AssertionError("Respons tidak lengkap harus ditolak")


def test_parse_ai_response_rejects_garbage():
    try:
        llm_coach._parse_ai_response("bukan json sama sekali")
    except ValueError:
        pass
    else:
        raise AssertionError("Respons bukan JSON harus ditolak")


def test_prompt_contains_summary_numbers():
    prompt = llm_coach._build_prompt(_payload())
    assert "7.5" in prompt
    assert "6 kali" in prompt
    assert "450" in prompt
    assert "600" in prompt
    assert "json" in prompt.lower()



def test_is_gemini_ready_without_key():
    with _gemini_key(""):
        assert llm_coach.is_gemini_ready() is False


def test_is_gemini_ready_with_key():
    with _gemini_key("dummy-key"):
        assert llm_coach.is_gemini_ready() is True


def test_generate_without_key_uses_fallback():
    with _gemini_key(""):
        result = llm_coach.generate_coach_advice(_payload())
    assert result.source == "fallback"
    assert result.evaluation and result.desk_fix and result.recommended_exercise


def test_generate_falls_back_when_gemini_fails():
    def _explode(_prompt: str):
        raise RuntimeError("Gemini timeout")

    with _gemini_key("dummy-key"), _mock_gemini_call(_explode):
        result = llm_coach.generate_coach_advice(_payload())
    assert result.source == "fallback"


def test_generate_uses_ai_when_gemini_ok():
    ai_text = (
        '{"evaluation": "Risiko sedang.", "desk_fix": "Rapikan monitor.", '
        '"recommended_exercise": "Lower Back Relief 10 menit."}'
    )

    def _ok(_prompt: str):
        return ai_text

    with _gemini_key("dummy-key"), _mock_gemini_call(_ok):
        result = llm_coach.generate_coach_advice(_payload())
    assert result.source == "ai"
    assert result.evaluation == "Risiko sedang."


def test_is_deepseek_ready_with_key():
    with _deepseek_key("dummy-key"):
        assert llm_coach.is_deepseek_ready() is True


def test_is_deepseek_ready_without_key():
    with _deepseek_key(""):
        assert llm_coach.is_deepseek_ready() is False


def test_generate_uses_deepseek_first():
    ai_text = (
        '{"evaluation": "Dari DeepSeek.", "desk_fix": "Atur kursi.", '
        '"recommended_exercise": "Desk Mobility Flow 5 menit."}'
    )

    def _ok(_prompt: str):
        return ai_text

    def _must_not_run(_prompt: str):
        raise AssertionError("Gemini tidak boleh dipanggil saat DeepSeek tersedia")

    with _deepseek_key("dummy-key"), _mock_deepseek_call(_ok), _mock_gemini_call(_must_not_run):
        result = llm_coach.generate_coach_advice(_payload())
    assert result.source == "ai"
    assert result.evaluation == "Dari DeepSeek."


def test_generate_falls_back_to_gemini_when_deepseek_fails():
    ai_text = (
        '{"evaluation": "Dari Gemini.", "desk_fix": "Rapikan monitor.", '
        '"recommended_exercise": "Core & Spine Stability 15 menit."}'
    )

    def _explode(_prompt: str):
        raise TimeoutError("deepseek timeout")

    def _ok(_prompt: str):
        return ai_text

    with _both_keys("dummy-key"), _mock_deepseek_call(_explode), _mock_gemini_call(_ok):
        result = llm_coach.generate_coach_advice(_payload())
    assert result.source == "ai"
    assert result.evaluation == "Dari Gemini."



# ============================ HTTP: endpoint ============================


def test_post_requires_bearer_token():
    with _gemini_key(""):
        res = client.post("/api/ai-coach", json=VALID_BODY)
    assert res.status_code == 401, res.text
    assert "Token tidak ditemukan" in res.json()["detail"]


def test_post_returns_fallback_advice_without_key():
    with _authenticated(), _gemini_key(""):
        res = client.post("/api/ai-coach", json=VALID_BODY, headers=AUTH_HEADERS)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["source"] == "fallback"
    assert body["evaluation"]
    assert body["desk_fix"]
    assert body["recommended_exercise"]
    assert set(body) == {"evaluation", "desk_fix", "recommended_exercise", "source"}


def test_post_returns_ai_advice_when_gemini_ok():
    ai_text = (
        '{"evaluation": "Postur perlu diperbaiki.", "desk_fix": "Naikkan monitor.", '
        '"recommended_exercise": "Core & Spine Stability 15 menit."}'
    )

    with (
        _authenticated(),
        _gemini_key("dummy-key"),
        _mock_gemini_call(lambda _prompt: ai_text),
    ):
        res = client.post("/api/ai-coach", json=VALID_BODY, headers=AUTH_HEADERS)

    assert res.status_code == 200, res.text
    body = res.json()
    assert body["source"] == "ai"
    assert body["evaluation"] == "Postur perlu diperbaiki."


def test_post_falls_back_when_gemini_fails():
    def _explode(_prompt: str):
        raise TimeoutError("gemini timeout")

    with (
        _authenticated(),
        _gemini_key("dummy-key"),
        _mock_gemini_call(_explode),
    ):
        res = client.post("/api/ai-coach", json=VALID_BODY, headers=AUTH_HEADERS)

    assert res.status_code == 200, res.text
    assert res.json()["source"] == "fallback"


def test_post_red_flag_gate_bypasses_llm_and_locks_exercise():
    def _must_not_run(_prompt: str):
        raise AssertionError("LLM tidak boleh dipanggil saat Red-Flag Gate aktif")

    with (
        _authenticated(),
        _both_keys("dummy-key"),
        _mock_deepseek_call(_must_not_run),
        _mock_gemini_call(_must_not_run),
    ):
        res_pain = client.post(
            "/api/ai-coach",
            json={**VALID_BODY, "pain_scale": 8},
            headers=AUTH_HEADERS,
        )
        res_symptom = client.post(
            "/api/ai-coach",
            json={**VALID_BODY, "pain_scale": 1, "has_red_flag_symptoms": True},
            headers=AUTH_HEADERS,
        )

    for res in (res_pain, res_symptom):
        assert res.status_code == 200, res.text
        body = res.json()
        assert body["source"] == "red_flag_gate"
        assert body["recommended_exercise"] == "Terkunci — Segera Periksa ke Dokter / Fisioterapis"
        assert set(body) == {"evaluation", "desk_fix", "recommended_exercise", "source"}


def test_post_rejects_out_of_range_values():
    cases = [
        ({"sitting_hours": 25}, "sitting_hours"),
        ({"sitting_hours": -1}, "sitting_hours"),
        ({"good_posture_pct": 101}, "good_posture_pct"),
        ({"slouch_count": -1}, "slouch_count"),
        ({"pain_scale": 11}, "pain_scale"),
        ({"weekly_met": -0.5}, "weekly_met"),
    ]
    with _authenticated(), _gemini_key(""):
        for overrides, field in cases:
            res = client.post(
                "/api/ai-coach",
                json={**VALID_BODY, **overrides},
                headers=AUTH_HEADERS,
            )
            assert res.status_code == 422, f"{overrides} -> {res.text}"
            payload = res.json()
            assert payload["detail"] == "Data yang dikirim tidak valid."
            assert payload["errors"][0]["field"] == field


def test_post_rejects_missing_sitting_hours():
    with _authenticated(), _gemini_key(""):
        res = client.post(
            "/api/ai-coach",
            json={k: v for k, v in VALID_BODY.items() if k != "sitting_hours"},
            headers=AUTH_HEADERS,
        )
    assert res.status_code == 422, res.text
    assert res.json()["errors"][0]["field"] == "sitting_hours"


if __name__ == "__main__":
    failures = 0
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            try:
                fn()
                print(f"PASS {name}")
            except AssertionError as exc:
                failures += 1
                print(f"FAIL {name}: {exc}")
    raise SystemExit(1 if failures else 0)

