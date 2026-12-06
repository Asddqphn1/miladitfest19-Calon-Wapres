"""Self-check Fitur 2 (skrining baseline & kalkulator risiko LBP).

Jalankan salah satu:
    python -m pytest tests/test_feature2.py -q
    python tests/test_feature2.py
"""

from __future__ import annotations

import os
import sys
from contextlib import contextmanager
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

# Nilai dummy agar dependency Supabase lolos konfigurasi tanpa memanggil jaringan.
os.environ.setdefault("SUPABASE_URL", "https://dummy-project.supabase.co")
os.environ.setdefault("SUPABASE_SERVICE_ROLE_KEY", "dummy-service-role-key")
os.environ.setdefault("CORS_ORIGINS", "http://localhost:5173")

from fastapi.testclient import TestClient  # noqa: E402
from postgrest.exceptions import APIError  # noqa: E402

from app.core.auth import get_user_client  # noqa: E402
from app.core.supabase import get_admin_client  # noqa: E402
from app.main import app  # noqa: E402
from app.services.lbp_calc import calculate_lbp_risk  # noqa: E402

client = TestClient(app)

USER_ID = "11111111-1111-1111-1111-111111111111"
ASSESSMENT_ID = "22222222-2222-2222-2222-222222222222"
AUTH_HEADERS = {"Authorization": "Bearer test-token"}
VALID_BODY = {"sitting_hours": 7.5, "reba_score": 5, "ipaq_met": 300, "pain_scale": 2}


class _FakeAuth:
    def __init__(self, handler):
        self._handler = handler

    def get_user(self, jwt: str):
        return self._handler(jwt)


class _FakeAdminClient:
    """Pengganti get_admin_client: hanya untuk verifikasi JWT di core/auth.py."""

    def __init__(self, handler):
        self.auth = _FakeAuth(handler)


class _FakeResult:
    def __init__(self, data):
        self.data = data


class _FakeQuery:
    def __init__(self, executor):
        self._executor = executor
        self.payload = None

    def insert(self, payload):
        self.payload = payload
        return self

    def select(self, *args, **kwargs):
        return self

    def single(self):
        return self

    def eq(self, *args, **kwargs):
        return self

    def order(self, *args, **kwargs):
        return self

    def limit(self, *args, **kwargs):
        return self

    def execute(self):
        return _FakeResult(self._executor(self))


class _FakeUserClient:
    """Pengganti get_user_client: menangkap query ke tabel lbp_assessments."""

    def __init__(self, executor):
        self._executor = executor
        self.queries: list[_FakeQuery] = []

    def table(self, name: str):
        assert name == "lbp_assessments", f"Tabel tak terduga: {name}"
        query = _FakeQuery(self._executor)
        self.queries.append(query)
        return query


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


def _install_user_client(executor) -> _FakeUserClient:
    fake = _FakeUserClient(executor)
    app.dependency_overrides[get_user_client] = lambda: fake
    return fake


def _must_not_reach_db(_query: _FakeQuery):
    raise AssertionError("Query database tidak boleh dieksekusi")


def _stored_row(payload: dict) -> dict:
    """Baris sebagaimana PostgREST mengembalikan hasil insert."""
    return {
        "id": ASSESSMENT_ID,
        "user_id": USER_ID,
        "sitting_hours": payload["sitting_hours"],
        "reba_score": payload["reba_score"],
        "ipaq_met": payload["ipaq_met"],
        "pain_scale": payload["pain_scale"],
        "risk_level": payload["risk_level"],
        "created_at": "2026-12-05T10:00:00+00:00",
    }


# ============================ Unit: kalkulator ============================


def test_calc_best_case_is_low_risk():
    result = calculate_lbp_risk(sitting_hours=2.0, reba_score=3, ipaq_met=1500, pain_scale=0)
    assert result.risk_level == "Rendah"
    assert result.badge_color == "Hijau"
    assert result.risk_score == 0
    assert result.who_comparison.meets_target is True
    assert result.who_comparison.gap_met == 900.0
    assert result.recommended_exercises == ["desk-mobility", "energizer-cardio"]
    assert len(result.recommendations) == 2


def test_calc_worst_case_is_high_risk():
    result = calculate_lbp_risk(sitting_hours=24.0, reba_score=15, ipaq_met=0, pain_scale=10)
    assert result.risk_level == "Tinggi"
    assert result.badge_color == "Merah"
    assert result.risk_score == 100
    assert result.is_red_flag is True
    assert result.who_comparison.meets_target is False
    assert result.who_comparison.gap_met == -600.0
    assert result.recommended_exercises == []
    assert result.recommendations == []


def test_calc_high_risk_without_red_flag_keeps_exercises():
    result = calculate_lbp_risk(sitting_hours=24.0, reba_score=15, ipaq_met=0, pain_scale=6)
    assert result.risk_level == "Tinggi"
    assert result.badge_color == "Merah"
    assert result.is_red_flag is False
    assert result.recommended_exercises == ["lower-back-relief", "core-spine-stability"]
    assert len(result.recommendations) == 2


def test_calc_red_flag_pain_threshold_locks_exercises():
    result = calculate_lbp_risk(sitting_hours=2.0, reba_score=3, ipaq_met=1500, pain_scale=7)
    assert result.risk_level == "Tinggi"
    assert result.badge_color == "Merah"
    assert result.is_red_flag is True
    assert result.has_red_flag_symptoms is False
    assert result.recommended_exercises == []
    assert result.recommendations == []


def test_calc_red_flag_symptoms_locks_exercises_even_low_score():
    result = calculate_lbp_risk(
        sitting_hours=2.0,
        reba_score=3,
        ipaq_met=1500,
        pain_scale=0,
        has_red_flag_symptoms=True,
    )
    assert result.risk_level == "Tinggi"
    assert result.badge_color == "Merah"
    assert result.is_red_flag is True
    assert result.has_red_flag_symptoms is True
    assert result.recommended_exercises == []
    assert result.recommendations == []


def test_calc_medium_risk_and_breakdown():
    result = calculate_lbp_risk(sitting_hours=7.0, reba_score=5, ipaq_met=300, pain_scale=2)
    assert result.risk_level == "Sedang"
    assert result.badge_color == "Kuning"
    assert result.risk_score == 45
    assert result.score_breakdown.sitting == 20
    assert result.score_breakdown.reba == 15
    assert result.score_breakdown.pain == 5
    assert result.score_breakdown.activity == 5
    assert result.score_breakdown.total == 45
    assert result.recommended_exercises == ["lower-back-relief", "desk-mobility"]


def test_calc_who_target_boundary():
    assert calculate_lbp_risk(6.0, 3, 600, 0).who_comparison.meets_target is True
    assert calculate_lbp_risk(6.0, 3, 599.99, 0).who_comparison.meets_target is False


def test_calc_score_thresholds():
    # 25 poin -> Rendah; 30 -> Sedang; 55 -> Sedang; 60 -> Tinggi.
    assert calculate_lbp_risk(4.0, 4, 600, 0).risk_level == "Rendah"
    assert calculate_lbp_risk(4.0, 4, 300, 0).risk_level == "Sedang"
    assert calculate_lbp_risk(8.0, 4, 300, 1).risk_level == "Sedang"
    assert calculate_lbp_risk(8.0, 8, 300, 0).risk_level == "Tinggi"


def test_calc_is_deterministic():
    a = calculate_lbp_risk(6.5, 7, 450, 3)
    b = calculate_lbp_risk(6.5, 7, 450, 3)
    assert a == b



# ============================ HTTP: endpoint ============================


def test_post_requires_bearer_token():
    with _authenticated():
        res = client.post("/api/lbp-assessments", json=VALID_BODY)
    assert res.status_code == 401, res.text
    assert "Token tidak ditemukan" in res.json()["detail"]


def test_post_success_returns_201():
    def executor(query: _FakeQuery):
        assert set(query.payload) == {
            "user_id",
            "sitting_hours",
            "reba_score",
            "ipaq_met",
            "pain_scale",
            "risk_level",
        }
        assert query.payload == {
            "user_id": USER_ID,
            "sitting_hours": 7.5,
            "reba_score": 5,
            "ipaq_met": 300.0,
            "pain_scale": 2,
            "risk_level": "Sedang",
        }
        return _stored_row(query.payload)

    with _authenticated():
        _install_user_client(executor)
        res = client.post("/api/lbp-assessments", json=VALID_BODY, headers=AUTH_HEADERS)

    assert res.status_code == 201, res.text
    body = res.json()
    assert body["id"] == ASSESSMENT_ID
    assert body["user_id"] == USER_ID
    assert body["sitting_hours"] == 7.5
    assert body["risk_level"] == "Sedang"
    assert body["badge_color"] == "Kuning"
    assert body["risk_score"] == 45
    assert body["score_breakdown"]["total"] == 45
    assert body["who_comparison"] == {
        "weekly_met": 300.0,
        "target_met": 600,
        "meets_target": False,
        "gap_met": -300.0,
    }
    assert body["recommended_exercises"] == ["lower-back-relief", "desk-mobility"]
    assert len(body["recommendations"]) == 2
    assert body["is_red_flag"] is False
    assert body["has_red_flag_symptoms"] is False
    assert body["created_at"].startswith("2026-12-05")


def test_post_red_flag_pain_7_forces_high_and_empty_exercises():
    def executor(query: _FakeQuery):
        assert set(query.payload) == {
            "user_id",
            "sitting_hours",
            "reba_score",
            "ipaq_met",
            "pain_scale",
            "risk_level",
        }
        assert query.payload["risk_level"] == "Tinggi"
        return _stored_row(query.payload)

    with _authenticated():
        _install_user_client(executor)
        res = client.post(
            "/api/lbp-assessments",
            json={"sitting_hours": 2.0, "reba_score": 3, "ipaq_met": 1500, "pain_scale": 7},
            headers=AUTH_HEADERS,
        )

    assert res.status_code == 201, res.text
    body = res.json()
    assert body["risk_level"] == "Tinggi"
    assert body["badge_color"] == "Merah"
    assert body["is_red_flag"] is True
    assert body["recommended_exercises"] == []
    assert body["recommendations"] == []


def test_post_red_flag_symptoms_forces_high_and_empty_exercises():
    def executor(query: _FakeQuery):
        assert set(query.payload) == {
            "user_id",
            "sitting_hours",
            "reba_score",
            "ipaq_met",
            "pain_scale",
            "risk_level",
        }
        assert query.payload["risk_level"] == "Tinggi"
        return _stored_row(query.payload)

    with _authenticated():
        _install_user_client(executor)
        res = client.post(
            "/api/lbp-assessments",
            json={
                "sitting_hours": 2.0,
                "reba_score": 3,
                "ipaq_met": 1500,
                "pain_scale": 1,
                "has_red_flag_symptoms": True,
            },
            headers=AUTH_HEADERS,
        )

    assert res.status_code == 201, res.text
    body = res.json()
    assert body["risk_level"] == "Tinggi"
    assert body["badge_color"] == "Merah"
    assert body["is_red_flag"] is True
    assert body["has_red_flag_symptoms"] is True
    assert body["recommended_exercises"] == []
    assert body["recommendations"] == []


def test_post_rejects_out_of_range_values():
    cases = [
        ({"sitting_hours": 25}, "sitting_hours"),
        ({"sitting_hours": -1}, "sitting_hours"),
        ({"reba_score": 0}, "reba_score"),
        ({"reba_score": 16}, "reba_score"),
        ({"pain_scale": 11}, "pain_scale"),
        ({"pain_scale": -1}, "pain_scale"),
        ({"ipaq_met": -0.5}, "ipaq_met"),
    ]
    with _authenticated():
        _install_user_client(_must_not_reach_db)
        for overrides, field in cases:
            res = client.post(
                "/api/lbp-assessments",
                json={**VALID_BODY, **overrides},
                headers=AUTH_HEADERS,
            )
            assert res.status_code == 422, f"{overrides} -> {res.text}"
            payload = res.json()
            assert payload["detail"] == "Data yang dikirim tidak valid."
            assert payload["errors"][0]["field"] == field
            assert payload["errors"][0]["message"]


def test_post_rejects_extra_decimal_places():
    with _authenticated():
        _install_user_client(_must_not_reach_db)
        res = client.post(
            "/api/lbp-assessments",
            json={**VALID_BODY, "sitting_hours": 7.55},
            headers=AUTH_HEADERS,
        )
    assert res.status_code == 422, res.text
    assert "di belakang koma" in res.json()["errors"][0]["message"]


def test_post_rejects_missing_field():
    with _authenticated():
        _install_user_client(_must_not_reach_db)
        res = client.post(
            "/api/lbp-assessments",
            json={"sitting_hours": 7.5},
            headers=AUTH_HEADERS,
        )
    assert res.status_code == 422, res.text
    fields = [error["field"] for error in res.json()["errors"]]
    assert "reba_score" in fields and "ipaq_met" in fields



def test_post_unknown_profile_returns_404():
    def executor(_query):
        raise APIError(
            {
                "message": (
                    'insert or update on table "lbp_assessments" violates foreign key '
                    'constraint "lbp_assessments_user_id_fkey"'
                ),
                "code": "23503",
            }
        )

    with _authenticated():
        _install_user_client(executor)
        res = client.post("/api/lbp-assessments", json=VALID_BODY, headers=AUTH_HEADERS)
    assert res.status_code == 404, res.text
    assert "Profil pengguna tidak ditemukan" in res.json()["detail"]


def test_post_rls_rejection_returns_503():
    def executor(_query):
        raise APIError(
            {
                "message": 'new row violates row-level security policy for table "lbp_assessments"',
                "code": "42501",
            }
        )

    with _authenticated():
        _install_user_client(executor)
        res = client.post("/api/lbp-assessments", json=VALID_BODY, headers=AUTH_HEADERS)
    assert res.status_code == 503, res.text
    assert "RLS" in res.json()["detail"]


def test_post_database_error_returns_503():
    def executor(_query):
        raise APIError({"message": "server error"})

    with _authenticated():
        _install_user_client(executor)
        res = client.post("/api/lbp-assessments", json=VALID_BODY, headers=AUTH_HEADERS)
    assert res.status_code == 503, res.text
    assert "Gagal menyimpan" in res.json()["detail"]


def test_post_network_error_returns_503():
    def executor(_query):
        raise RuntimeError("connection reset by peer")

    with _authenticated():
        _install_user_client(executor)
        res = client.post("/api/lbp-assessments", json=VALID_BODY, headers=AUTH_HEADERS)
    assert res.status_code == 503, res.text
    assert "tidak dapat dihubungi" in res.json()["detail"]


def test_get_latest_returns_200():
    row = {
        "id": ASSESSMENT_ID,
        "user_id": USER_ID,
        "sitting_hours": 6.5,
        "reba_score": 9,
        "ipaq_met": 500,
        "pain_scale": 4,
        "risk_level": "Tinggi",
        "created_at": "2026-12-05T10:00:00+00:00",
    }

    with _authenticated():
        _install_user_client(lambda _query: [row])
        res = client.get("/api/lbp-assessments/latest", headers=AUTH_HEADERS)

    assert res.status_code == 200, res.text
    body = res.json()
    # 20 (duduk 6.5 jam) + 25 (REBA 9) + 15 (nyeri 4) + 5 (MET 500) = 65 -> Tinggi
    assert body["risk_score"] == 65
    assert body["risk_level"] == "Tinggi"
    assert body["badge_color"] == "Merah"
    assert body["id"] == ASSESSMENT_ID
    assert body["recommended_exercises"] == ["lower-back-relief", "core-spine-stability"]
    assert body["created_at"].startswith("2026-12-05")


def test_get_latest_empty_returns_404():
    with _authenticated():
        _install_user_client(lambda _query: [])
        res = client.get("/api/lbp-assessments/latest", headers=AUTH_HEADERS)
    assert res.status_code == 404, res.text
    assert "Belum ada hasil skrining" in res.json()["detail"]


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

