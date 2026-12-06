"""QA tambahan: edge case & type-confusion di luar cakupan test existing.

Tidak mengubah kode produksi. Jalankan: python -m pytest tests/test_qa_extra.py -q
"""

from __future__ import annotations

import os
import sys
from contextlib import contextmanager
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

os.environ.setdefault("SUPABASE_URL", "https://dummy-project.supabase.co")
os.environ.setdefault("SUPABASE_SERVICE_ROLE_KEY", "dummy-service-role-key")
os.environ.setdefault("CORS_ORIGINS", "http://localhost:5173")
os.environ.pop("GEMINI_API_KEY", None)
# Cegah load_dotenv memuat key asli dari backend/.env agar suite tidak memanggil LLM live.
os.environ.setdefault("DEEPSEEK_API_KEY", "")

from fastapi.testclient import TestClient  # noqa: E402

from app.core.auth import get_user_client  # noqa: E402
from app.core.supabase import get_admin_client  # noqa: E402
from app.main import app  # noqa: E402

client = TestClient(app)
USER_ID = "11111111-1111-1111-1111-111111111111"
AUTH = {"Authorization": "Bearer test-token"}


class _FakeAuth:
    def get_user(self, _jwt: str):
        user = SimpleNamespace(
            id=USER_ID, email="qa@ergopulse.id", user_metadata={"full_name": "QA"}
        )
        return SimpleNamespace(user=user)


class _FakeAdmin:
    def __init__(self):
        self.auth = _FakeAuth()


class _FakeResult:
    def __init__(self, data):
        self.data = data


class _FakeQuery:
    def __init__(self, executor):
        self._executor = executor
        self.method = "select"
        self.payload = None

    def insert(self, payload):
        self.method = "insert"
        self.payload = payload
        return self

    def update(self, payload):
        self.method = "update"
        self.payload = payload
        return self

    def select(self, *a, **k):
        return self

    def single(self):
        return self

    def eq(self, *a, **k):
        return self

    def order(self, *a, **k):
        return self

    def limit(self, *a, **k):
        return self

    def gte(self, *a, **k):
        return self

    def execute(self):
        return _FakeResult(self._executor(self))


@contextmanager
def authed():
    app.dependency_overrides[get_admin_client] = _FakeAdmin
    try:
        yield
    finally:
        app.dependency_overrides.clear()


@contextmanager
def no_llm_keys():
    """Matikan DeepSeek & Gemini di level settings agar test fallback deterministik."""
    from app.core.config import settings

    original_ds = settings.deepseek_api_key
    original_g = settings.gemini_api_key
    settings.deepseek_api_key = ""
    settings.gemini_api_key = ""
    try:
        yield
    finally:
        settings.deepseek_api_key = original_ds
        settings.gemini_api_key = original_g



# ===================== Type confusion & payload ekstrem =====================


def test_lbp_accepts_numeric_string_for_decimal():
    """OpenAPI deklarasikan anyOf number/string; Pydantic lax menerima '7.5'."""
    install_user_client({"lbp_assessments": lambda q: {
        "id": "22222222-2222-2222-2222-222222222222", "user_id": USER_ID,
        "sitting_hours": 7.5, "reba_score": 5, "ipaq_met": 300.0, "pain_scale": 2,
        "risk_level": "Sedang", "created_at": "2026-12-05T10:00:00+00:00",
    }})
    with authed():
        res = client.post(
            "/api/lbp-assessments",
            json={"sitting_hours": "7.5", "reba_score": "5", "ipaq_met": "300", "pain_scale": "2"},
            headers=AUTH,
        )
    assert res.status_code == 201, res.text


def test_lbp_rejects_null_required_field():
    install_user_client({"lbp_assessments": lambda q: (_ for _ in ()).throw(AssertionError("tidak boleh sampai DB"))})
    with authed():
        res = client.post(
            "/api/lbp-assessments",
            json={"sitting_hours": None, "reba_score": 5, "ipaq_met": 300},
            headers=AUTH,
        )
    assert res.status_code == 422, res.text
    assert res.json()["errors"][0]["field"] == "sitting_hours"


def test_lbp_bool_for_int_field_dikoerasi_jadi_angka():
    """Perilaku aktual Pydantic 2 lax: True -> 1, False -> 0 (diterima, bukan 422)."""
    def executor(q):
        assert q.payload["reba_score"] == 1
        return {
            "id": "22222222-2222-2222-2222-222222222222", "user_id": USER_ID,
            "sitting_hours": 7.5, "reba_score": 1, "ipaq_met": 300.0, "pain_scale": 2,
            "risk_level": "Sedang", "created_at": "2026-12-05T10:00:00+00:00",
        }

    install_user_client({"lbp_assessments": executor})
    with authed():
        res = client.post(
            "/api/lbp-assessments",
            json={"sitting_hours": 7.5, "reba_score": True, "ipaq_met": 300},
            headers=AUTH,
        )
    assert res.status_code == 201, res.text
    assert res.json()["reba_score"] == 1


def test_lbp_rejects_fractional_reba():
    install_user_client({"lbp_assessments": lambda q: (_ for _ in ()).throw(AssertionError("tidak boleh sampai DB"))})
    with authed():
        res = client.post(
            "/api/lbp-assessments",
            json={"sitting_hours": 7.5, "reba_score": 5.5, "ipaq_met": 300},
            headers=AUTH,
        )
    assert res.status_code == 422, res.text


def test_lbp_boundary_values_accepted():
    row = {
        "id": "22222222-2222-2222-2222-222222222222", "user_id": USER_ID,
        "sitting_hours": 24.0, "reba_score": 15, "ipaq_met": 999999.99, "pain_scale": 10,
        "risk_level": "Tinggi", "created_at": "2026-12-05T10:00:00+00:00",
    }
    install_user_client({"lbp_assessments": lambda q: row})
    with authed():
        res = client.post(
            "/api/lbp-assessments",
            json={"sitting_hours": 24, "reba_score": 15, "ipaq_met": 999999.99, "pain_scale": 10},
            headers=AUTH,
        )
    assert res.status_code == 201, res.text
    assert res.json()["risk_score"] == 90


def test_lbp_ignores_extra_fields():
    row = {
        "id": "22222222-2222-2222-2222-222222222222", "user_id": USER_ID,
        "sitting_hours": 7.5, "reba_score": 5, "ipaq_met": 300.0, "pain_scale": 2,
        "risk_level": "Sedang", "created_at": "2026-12-05T10:00:00+00:00",
    }
    install_user_client({"lbp_assessments": lambda q: row})
    with authed():
        res = client.post(
            "/api/lbp-assessments",
            json={"sitting_hours": 7.5, "reba_score": 5, "ipaq_met": 300, "hacker_field": "x"},
            headers=AUTH,
        )
    assert res.status_code == 201, res.text


def test_lbp_empty_json_body_422():
    install_user_client({"lbp_assessments": lambda q: (_ for _ in ()).throw(AssertionError("tidak boleh sampai DB"))})
    with authed():
        res = client.post("/api/lbp-assessments", json={}, headers=AUTH)
    assert res.status_code == 422, res.text
    fields = {e["field"] for e in res.json()["errors"]}
    assert {"sitting_hours", "reba_score", "ipaq_met"} <= fields


def test_lbp_body_array_ditolak():
    install_user_client({"lbp_assessments": lambda q: (_ for _ in ()).throw(AssertionError("tidak boleh sampai DB"))})
    with authed():
        res = client.post("/api/lbp-assessments", json=[1, 2, 3], headers=AUTH)
    assert res.status_code == 422, res.text


def test_focus_session_boundary_max():
    def executor(q):
        if q.method == "insert":
            return {
                "id": "33333333-3333-3333-3333-333333333333", "user_id": USER_ID,
                "duration_min": 1440, "good_posture_pct": 100.0, "slouch_count": 100000,
                "break_completed": False, "stretch_minutes": 0,
                "created_at": "2026-12-05T10:00:00+00:00",
            }
        return []

    install_user_client({
        "focus_sessions": executor,
        "profiles": lambda q: (_ for _ in ()).throw(AssertionError("profiles tidak boleh di-query")),
    })
    with authed():
        res = client.post(
            "/api/focus-sessions",
            json={"duration_min": 1440, "good_posture_pct": 100, "slouch_count": 100000},
            headers=AUTH,
        )
    assert res.status_code == 201, res.text


def test_focus_session_zero_stretch_explicit_wins():
    def executor(q):
        if q.method == "insert":
            assert q.payload["stretch_minutes"] == 0
            return {
                "id": "33333333-3333-3333-3333-333333333333", "user_id": USER_ID,
                "duration_min": 10, "good_posture_pct": 90.0, "slouch_count": 1,
                "break_completed": True, "stretch_minutes": 0,
                "created_at": "2026-12-05T10:00:00+00:00",
            }
        return {"daily_streak": 2, "last_active_date": "2026-12-05", "weekly_met_target": 600}

    def profile_executor(q):
        if q.method == "update":
            return {"daily_streak": 2, "last_active_date": "2026-12-05"}
        return {"daily_streak": 2, "last_active_date": None, "weekly_met_target": 600}

    install_user_client({"focus_sessions": executor, "profiles": profile_executor})
    with authed():
        res = client.post(
            "/api/focus-sessions",
            json={"duration_min": 10, "break_completed": True, "stretch_minutes": 0},
            headers=AUTH,
        )
    assert res.status_code == 201, res.text
    assert res.json()["stretch_minutes"] == 0


def test_focus_session_duration_min_0_ok():
    def executor(q):
        return {
            "id": "33333333-3333-3333-3333-333333333333", "user_id": USER_ID,
            "duration_min": 0, "good_posture_pct": 100.0, "slouch_count": 0,
            "break_completed": False, "stretch_minutes": 0,
            "created_at": "2026-12-05T10:00:00+00:00",
        }

    install_user_client({
        "focus_sessions": executor,
        "profiles": lambda q: (_ for _ in ()).throw(AssertionError("profiles tidak boleh di-query")),
    })
    with authed():
        res = client.post("/api/focus-sessions", json={"duration_min": 0}, headers=AUTH)
    assert res.status_code == 201, res.text


def test_exercise_log_boundary_duration_1_and_60():
    for dur in (1, 60):
        def executor(q, dur=dur):
            if q.method == "insert":
                return {
                    "id": "44444444-4444-4444-4444-444444444444", "user_id": USER_ID,
                    "exercise_id": "desk-mobility", "exercise_name": "Desk Mobility Flow",
                    "duration_min": dur, "met_value": 3.0, "met_minutes": dur * 3.0,
                    "created_at": "2026-12-05T10:00:00+00:00",
                }
            return [{"met_minutes": 0}]

        install_user_client({
            "exercise_logs": executor,
            "profiles": lambda q: {"daily_streak": 1, "last_active_date": None, "weekly_met_target": 600},
        })
        with authed():
            res = client.post(
                "/api/exercise-logs",
                json={"exercise_id": "desk-mobility", "duration_min": dur},
                headers=AUTH,
            )
        assert res.status_code == 201, res.text


def test_exercise_log_case_sensitive_exercise_id():
    install_user_client({"exercise_logs": lambda q: (_ for _ in ()).throw(AssertionError("tidak boleh sampai DB"))})
    with authed():
        res = client.post(
            "/api/exercise-logs",
            json={"exercise_id": "Desk-Mobility", "duration_min": 5},
            headers=AUTH,
        )
    assert res.status_code == 422, res.text


def test_ai_coach_minimal_payload_uses_defaults():
    with authed(), no_llm_keys():
        res = client.post("/api/ai-coach", json={"sitting_hours": 3}, headers=AUTH)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["source"] == "fallback"
    assert body["evaluation"] and body["desk_fix"] and body["recommended_exercise"]


def test_ai_coach_null_optional_fields_422():
    with authed():
        res = client.post(
            "/api/ai-coach",
            json={"sitting_hours": 3, "slouch_count": None, "pain_scale": None},
            headers=AUTH,
        )
    assert res.status_code == 422, res.text


def test_ai_coach_sitting_tiga_desimal_ditolak():
    with authed():
        res = client.post("/api/ai-coach", json={"sitting_hours": 7.555}, headers=AUTH)
    assert res.status_code == 422, res.text
    assert "di belakang koma" in res.json()["errors"][0]["message"]


def test_duplicate_post_tanpa_idempotency_key_dua_baris():
    """POST dua kali payload sama: keduanya 201 (tidak ada idempotency)."""
    calls = {"n": 0}

    def executor(q):
        calls["n"] += 1
        return {
            "id": f"22222222-2222-2222-2222-22222222222{calls['n']}", "user_id": USER_ID,
            "sitting_hours": 7.5, "reba_score": 5, "ipaq_met": 300.0, "pain_scale": 2,
            "risk_level": "Sedang", "created_at": "2026-12-05T10:00:00+00:00",
        }

    install_user_client({"lbp_assessments": executor})
    with authed():
        r1 = client.post(
            "/api/lbp-assessments",
            json={"sitting_hours": 7.5, "reba_score": 5, "ipaq_met": 300},
            headers=AUTH,
        )
        r2 = client.post(
            "/api/lbp-assessments",
            json={"sitting_hours": 7.5, "reba_score": 5, "ipaq_met": 300},
            headers=AUTH,
        )
    assert r1.status_code == 201 and r2.status_code == 201
    assert r1.json()["id"] != r2.json()["id"]

    install_user_client({"lbp_assessments": lambda q: (_ for _ in ()).throw(AssertionError("tidak boleh sampai DB"))})
    with authed():
        res = client.post("/api/lbp-assessments", json=[1, 2, 3], headers=AUTH)
    assert res.status_code == 422, res.text


def test_lbp_ipaq_met_tiga_desimal_ditolak():
    install_user_client({"lbp_assessments": lambda q: (_ for _ in ()).throw(AssertionError("tidak boleh sampai DB"))})
    with authed():
        res = client.post(
            "/api/lbp-assessments",
            json={"sitting_hours": 7.5, "reba_score": 5, "ipaq_met": 300.123},
            headers=AUTH,
        )
    assert res.status_code == 422, res.text


def install_user_client(executors):
    """executors: dict nama tabel -> executor(query)."""
    class _FakeUser:
        def table(self, name):
            return _FakeQuery(executors[name])

    app.dependency_overrides[get_user_client] = lambda: _FakeUser()
