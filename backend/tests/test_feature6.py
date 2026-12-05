"""Self-check Fitur 6 (katalog Micro-Exercise & MET tracker).

Jalankan salah satu:
    python -m pytest tests/test_feature6.py -q
    python tests/test_feature6.py
"""

from __future__ import annotations

import os
import sys
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

# Nilai dummy agar dependency Supabase lolos konfigurasi tanpa memanggil jaringan.
os.environ.setdefault("SUPABASE_URL", "https://dummy-project.supabase.co")
os.environ.setdefault("SUPABASE_SERVICE_ROLE_KEY", "dummy-service-role-key")
os.environ.setdefault("CORS_ORIGINS", "http://localhost:5173")

from fastapi.testclient import TestClient  # noqa: E402
from postgrest.exceptions import APIError  # noqa: E402
from pydantic import ValidationError  # noqa: E402

from app.core.auth import get_user_client  # noqa: E402
from app.core.supabase import get_admin_client  # noqa: E402
from app.main import app  # noqa: E402
from app.schemas.exercise import EXERCISE_CATALOG, ExerciseLogRequest  # noqa: E402

client = TestClient(app)

USER_ID = "11111111-1111-1111-1111-111111111111"
LOG_ID = "44444444-4444-4444-4444-444444444444"
AUTH_HEADERS = {"Authorization": "Bearer test-token"}
TODAY = datetime.now(timezone.utc).date()
YESTERDAY = TODAY - timedelta(days=1)


class _FakeAuth:
    def __init__(self, handler):
        self._handler = handler

    def get_user(self, jwt: str):
        return self._handler(jwt)


class _FakeAdminClient:
    def __init__(self, handler):
        self.auth = _FakeAuth(handler)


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

    def select(self, *args, **kwargs):
        return self

    def single(self):
        return self

    def eq(self, *args, **kwargs):
        return self

    def gte(self, *args, **kwargs):
        return self

    def order(self, *args, **kwargs):
        return self

    def limit(self, *args, **kwargs):
        return self

    def execute(self):
        return _FakeResult(self._executor(self))


class _FakeUserClient:
    """Pengganti get_user_client: satu executor per nama tabel."""

    def __init__(self, executors: dict):
        self._executors = executors
        self.queries: list[tuple[str, _FakeQuery]] = []

    def table(self, name: str):
        assert name in ("exercise_logs", "profiles"), f"Tabel tak terduga: {name}"
        query = _FakeQuery(self._executors[name])
        self.queries.append((name, query))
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


def _install_user_client(executors) -> _FakeUserClient:
    fake = _FakeUserClient(executors)
    app.dependency_overrides[get_user_client] = lambda: fake
    return fake


def _must_not_run(table: str):
    def _reject(_query):
        raise AssertionError(f"Tabel {table} tidak boleh di-query")

    return _reject


def _log_row(payload: dict) -> dict:
    """Baris sebagaimana PostgREST mengembalikan hasil insert (met_minutes = GENERATED)."""
    return {
        "id": LOG_ID,
        "user_id": USER_ID,
        "exercise_id": payload["exercise_id"],
        "exercise_name": payload["exercise_name"],
        "duration_min": payload["duration_min"],
        "met_value": payload["met_value"],
        "met_minutes": payload["duration_min"] * payload["met_value"],
        "created_at": "2026-12-05T10:00:00+00:00",
    }


def _profile_row(daily_streak: int, last_active, weekly_met_target: int = 600) -> dict:
    return {
        "daily_streak": daily_streak,
        "last_active_date": last_active.isoformat() if last_active else None,
        "weekly_met_target": weekly_met_target,
    }


# ============================ Unit: katalog & validasi ============================


def test_catalog_has_four_prd_exercises():
    assert set(EXERCISE_CATALOG) == {
        "desk-mobility",
        "lower-back-relief",
        "energizer-cardio",
        "core-spine-stability",
    }


def test_catalog_matches_frontend_names_and_mets():
    assert EXERCISE_CATALOG["desk-mobility"] == {
        "exercise_name": "Desk Mobility Flow",
        "duration_min": 5,
        "met_value": 3.0,
    }
    assert EXERCISE_CATALOG["lower-back-relief"]["met_value"] == 3.5
    assert EXERCISE_CATALOG["energizer-cardio"]["met_value"] == 5.0
    assert EXERCISE_CATALOG["core-spine-stability"]["met_value"] == 4.0
    for entry in EXERCISE_CATALOG.values():
        assert 0 < entry["met_value"] <= 5  # CHECK numeric(4,2) > 0 di schema.md


def test_request_rejects_unknown_exercise_id():
    try:
        ExerciseLogRequest(exercise_id="unknown-exercise", duration_min=10)
    except ValidationError as exc:
        assert exc.errors()[0]["type"] == "literal_error"
    else:
        raise AssertionError("exercise_id di luar katalog harus ditolak")


def test_request_rejects_out_of_range_duration():
    for bad in (0, -5, 61):
        try:
            ExerciseLogRequest(exercise_id="desk-mobility", duration_min=bad)
        except ValidationError:
            continue
        raise AssertionError(f"durasi {bad} harus ditolak")


def test_request_rejects_missing_exercise_id():
    try:
        ExerciseLogRequest(duration_min=10)
    except ValidationError as exc:
        assert exc.errors()[0]["loc"] == ("exercise_id",)
    else:
        raise AssertionError("exercise_id wajib diisi")



# ============================ HTTP: endpoint ============================


def test_post_requires_bearer_token():
    res = client.post(
        "/api/exercise-logs",
        json={"exercise_id": "desk-mobility", "duration_min": 5},
    )
    assert res.status_code == 401, res.text
    assert "Token tidak ditemukan" in res.json()["detail"]


def test_post_success_updates_streak_and_weekly_progress():
    def exercise_executor(query: _FakeQuery):
        if query.method == "insert":
            # Kolom persis schema.md; met_minutes TIDAK dikirim (kolom GENERATED).
            assert query.payload == {
                "user_id": USER_ID,
                "exercise_id": "lower-back-relief",
                "exercise_name": "Lower Back Relief",
                "duration_min": 10,
                "met_value": 3.5,
            }
            return _log_row(query.payload)
        return [{"met_minutes": 35.0}]

    def profile_executor(query: _FakeQuery):
        if query.method == "update":
            assert query.payload["daily_streak"] == 3
            assert query.payload["last_active_date"] == TODAY.isoformat()
            return _profile_row(3, TODAY)
        return _profile_row(2, YESTERDAY)

    with _authenticated():
        fake = _install_user_client(
            {"exercise_logs": exercise_executor, "profiles": profile_executor}
        )
        res = client.post(
            "/api/exercise-logs",
            json={"exercise_id": "lower-back-relief", "duration_min": 10},
            headers=AUTH_HEADERS,
        )

    assert res.status_code == 201, res.text
    body = res.json()
    assert body["id"] == LOG_ID
    assert body["user_id"] == USER_ID
    assert body["exercise_id"] == "lower-back-relief"
    assert body["exercise_name"] == "Lower Back Relief"
    assert body["duration_min"] == 10
    assert body["met_value"] == 3.5
    assert body["met_minutes"] == 35.0
    assert body["weekly"] == {
        "weekly_met": 35.0,
        "weekly_met_target": 600,
        "meets_target": False,
        "progress_pct": 6,
    }
    assert body["streak"] == {
        "daily_streak": 3,
        "last_active_date": TODAY.isoformat(),
        "streak_updated": True,
    }
    # Urutan query: insert exercise_logs -> select profiles -> update profiles -> agregat.
    assert [(n, q.method) for n, q in fake.queries] == [
        ("exercise_logs", "insert"),
        ("profiles", "select"),
        ("profiles", "update"),
        ("exercise_logs", "select"),
    ]


def test_post_same_day_keeps_streak():
    def exercise_executor(query: _FakeQuery):
        if query.method == "insert":
            return _log_row(query.payload)
        return [{"met_minutes": 35.0}]

    def profile_executor(query: _FakeQuery):
        assert query.method == "select"
        return _profile_row(3, TODAY)

    with _authenticated():
        fake = _install_user_client(
            {"exercise_logs": exercise_executor, "profiles": profile_executor}
        )
        res = client.post(
            "/api/exercise-logs",
            json={"exercise_id": "desk-mobility", "duration_min": 5},
            headers=AUTH_HEADERS,
        )

    assert res.status_code == 201, res.text
    body = res.json()
    assert body["streak"] == {
        "daily_streak": 3,
        "last_active_date": TODAY.isoformat(),
        "streak_updated": False,
    }
    assert [q.method for n, q in fake.queries if n == "profiles"] == ["select"]
    assert body["met_minutes"] == 15.0



def test_post_weekly_progress_sums_multiple_logs():
    def exercise_executor(query: _FakeQuery):
        if query.method == "insert":
            return _log_row(query.payload)
        return [{"met_minutes": 35.0}, {"met_minutes": 20.0}]

    with _authenticated():
        _install_user_client(
            {"exercise_logs": exercise_executor, "profiles": lambda q: _profile_row(1, TODAY)}
        )
        res = client.post(
            "/api/exercise-logs",
            json={"exercise_id": "energizer-cardio", "duration_min": 10},
            headers=AUTH_HEADERS,
        )

    assert res.status_code == 201, res.text
    weekly = res.json()["weekly"]
    assert weekly["weekly_met"] == 55.0
    assert weekly["progress_pct"] == 9  # round(55 / 600 * 100)
    assert weekly["meets_target"] is False


def test_post_weekly_progress_capped_at_100():
    def exercise_executor(query: _FakeQuery):
        if query.method == "insert":
            return _log_row(query.payload)
        return [{"met_minutes": 700.0}]

    with _authenticated():
        _install_user_client(
            {"exercise_logs": exercise_executor, "profiles": lambda q: _profile_row(1, TODAY)}
        )
        res = client.post(
            "/api/exercise-logs",
            json={"exercise_id": "energizer-cardio", "duration_min": 10},
            headers=AUTH_HEADERS,
        )

    assert res.status_code == 201, res.text
    weekly = res.json()["weekly"]
    assert weekly == {
        "weekly_met": 700.0,
        "weekly_met_target": 600,
        "meets_target": True,
        "progress_pct": 100,
    }


def test_post_uses_profile_weekly_met_target():
    def exercise_executor(query: _FakeQuery):
        if query.method == "insert":
            return _log_row(query.payload)
        return [{"met_minutes": 35.0}]

    with _authenticated():
        _install_user_client(
            {
                "exercise_logs": exercise_executor,
                "profiles": lambda q: _profile_row(1, TODAY, weekly_met_target=100),
            }
        )
        res = client.post(
            "/api/exercise-logs",
            json={"exercise_id": "desk-mobility", "duration_min": 5},
            headers=AUTH_HEADERS,
        )

    assert res.status_code == 201, res.text
    weekly = res.json()["weekly"]
    assert weekly["weekly_met_target"] == 100
    assert weekly["meets_target"] is False  # 35 < 100
    assert weekly["progress_pct"] == 35


def test_post_unknown_profile_returns_404():
    def exercise_executor(_query):
        raise APIError(
            {
                "message": (
                    'insert or update on table "exercise_logs" violates foreign key '
                    'constraint "exercise_logs_user_id_fkey"'
                ),
                "code": "23503",
            }
        )

    with _authenticated():
        _install_user_client(
            {"exercise_logs": exercise_executor, "profiles": _must_not_run("profiles")}
        )
        res = client.post(
            "/api/exercise-logs",
            json={"exercise_id": "desk-mobility", "duration_min": 5},
            headers=AUTH_HEADERS,
        )
    assert res.status_code == 404, res.text
    assert "Profil pengguna tidak ditemukan" in res.json()["detail"]


def test_post_database_error_returns_503():
    def exercise_executor(_query):
        raise APIError({"message": "server error"})

    with _authenticated():
        _install_user_client(
            {"exercise_logs": exercise_executor, "profiles": _must_not_run("profiles")}
        )
        res = client.post(
            "/api/exercise-logs",
            json={"exercise_id": "desk-mobility", "duration_min": 5},
            headers=AUTH_HEADERS,
        )
    assert res.status_code == 503, res.text
    assert "Gagal menyimpan data" in res.json()["detail"]


def test_post_network_error_returns_503():
    def exercise_executor(_query):
        raise RuntimeError("connection reset by peer")

    with _authenticated():
        _install_user_client(
            {"exercise_logs": exercise_executor, "profiles": _must_not_run("profiles")}
        )
        res = client.post(
            "/api/exercise-logs",
            json={"exercise_id": "desk-mobility", "duration_min": 5},
            headers=AUTH_HEADERS,
        )
    assert res.status_code == 503, res.text
    assert "tidak dapat dihubungi" in res.json()["detail"]


def test_post_rejects_invalid_payload():
    cases = [
        {"exercise_id": "unknown", "duration_min": 5},
        {"exercise_id": "desk-mobility", "duration_min": 0},
        {"exercise_id": "desk-mobility", "duration_min": 61},
        {"exercise_id": "desk-mobility", "duration_min": -1},
        {"duration_min": 5},
    ]
    with _authenticated():
        _install_user_client(
            {
                "exercise_logs": _must_not_run("exercise_logs"),
                "profiles": _must_not_run("profiles"),
            }
        )
        for body in cases:
            res = client.post("/api/exercise-logs", json=body, headers=AUTH_HEADERS)
            assert res.status_code == 422, f"{body} -> {res.text}"
            payload = res.json()
            assert payload["detail"] == "Data yang dikirim tidak valid."
            assert payload["errors"]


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

