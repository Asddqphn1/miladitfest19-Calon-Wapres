"""Self-check Fitur 4 (log sesi fokus & daily streak).

Jalankan salah satu:
    python -m pytest tests/test_feature4.py -q
    python tests/test_feature4.py
"""

from __future__ import annotations

import os
import sys
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone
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
from app.services.streak_service import next_streak  # noqa: E402

client = TestClient(app)

USER_ID = "11111111-1111-1111-1111-111111111111"
SESSION_ID = "33333333-3333-3333-3333-333333333333"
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
        assert name in ("focus_sessions", "profiles"), f"Tabel tak terduga: {name}"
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


def _session_row(payload: dict) -> dict:
    """Baris sebagaimana PostgREST mengembalikan hasil insert."""
    return {
        "id": SESSION_ID,
        "user_id": USER_ID,
        "duration_min": payload["duration_min"],
        "good_posture_pct": payload["good_posture_pct"],
        "slouch_count": payload["slouch_count"],
        "break_completed": payload["break_completed"],
        "stretch_minutes": payload["stretch_minutes"],
        "created_at": "2026-12-05T10:00:00+00:00",
    }


def _profile_row(daily_streak: int, last_active: date | None) -> dict:
    return {
        "daily_streak": daily_streak,
        "last_active_date": last_active.isoformat() if last_active else None,
    }


# ============================ Unit: daily streak ============================


def test_streak_first_time_starts_at_one():
    assert next_streak(0, None, TODAY) == (1, True)


def test_streak_continues_from_yesterday():
    assert next_streak(4, YESTERDAY, TODAY) == (5, True)


def test_streak_stays_when_active_today():
    assert next_streak(3, TODAY, TODAY) == (3, False)


def test_streak_resets_after_gap():
    assert next_streak(9, TODAY - timedelta(days=3), TODAY) == (1, True)



# ============================ HTTP: endpoint ============================


def test_post_requires_bearer_token():
    with _authenticated():
        res = client.post("/api/focus-sessions", json={"duration_min": 45})
    assert res.status_code == 401, res.text
    assert "Token tidak ditemukan" in res.json()["detail"]


def test_post_session_without_break_returns_201():
    def session_executor(query: _FakeQuery):
        assert query.payload == {
            "user_id": USER_ID,
            "duration_min": 45,
            "good_posture_pct": 92.5,
            "slouch_count": 4,
            "break_completed": False,
            "stretch_minutes": 0,
        }
        return _session_row(query.payload)

    with _authenticated():
        fake = _install_user_client(
            {"focus_sessions": session_executor, "profiles": _must_not_run("profiles")}
        )
        res = client.post(
            "/api/focus-sessions",
            json={
                "duration_min": 45,
                "good_posture_pct": 92.5,
                "slouch_count": 4,
                "break_completed": False,
            },
            headers=AUTH_HEADERS,
        )

    assert res.status_code == 201, res.text
    body = res.json()
    assert body["id"] == SESSION_ID
    assert body["user_id"] == USER_ID
    assert body["duration_min"] == 45
    assert body["good_posture_pct"] == 92.5
    assert body["break_completed"] is False
    assert body["stretch_minutes"] == 0
    assert body["streak"] == {"daily_streak": 0, "last_active_date": None, "streak_updated": False}
    # Tabel profiles tidak disentuh saat break tidak dituntaskan.
    assert [name for name, _ in fake.queries] == ["focus_sessions"]


def test_post_break_updates_streak_first_time():
    def session_executor(query: _FakeQuery):
        # Default stretch 3 menit sesuai catatan schema.md saat break selesai.
        assert query.payload["break_completed"] is True
        assert query.payload["stretch_minutes"] == 3
        return _session_row(query.payload)

    def profile_executor(query: _FakeQuery):
        if query.method == "update":
            assert query.payload["daily_streak"] == 1
            assert query.payload["last_active_date"] == TODAY.isoformat()
            assert "updated_at" in query.payload
            return _profile_row(1, TODAY)
        return _profile_row(0, None)

    with _authenticated():
        _install_user_client({"focus_sessions": session_executor, "profiles": profile_executor})
        res = client.post(
            "/api/focus-sessions",
            json={"duration_min": 0, "break_completed": True},
            headers=AUTH_HEADERS,
        )

    assert res.status_code == 201, res.text
    body = res.json()
    assert body["stretch_minutes"] == 3
    assert body["streak"] == {
        "daily_streak": 1,
        "last_active_date": TODAY.isoformat(),
        "streak_updated": True,
    }



def test_post_break_same_day_keeps_streak():
    def session_executor(query):
        return _session_row(query.payload)

    def profile_executor(query: _FakeQuery):
        assert query.method == "select"
        return _profile_row(3, TODAY)

    with _authenticated():
        fake = _install_user_client(
            {"focus_sessions": session_executor, "profiles": profile_executor}
        )
        res = client.post(
            "/api/focus-sessions",
            json={"duration_min": 45, "break_completed": True},
            headers=AUTH_HEADERS,
        )

    assert res.status_code == 201, res.text
    body = res.json()
    assert body["streak"] == {
        "daily_streak": 3,
        "last_active_date": TODAY.isoformat(),
        "streak_updated": False,
    }
    # Tidak ada UPDATE profiles: streak hari ini sudah tercatat.
    assert [q.method for name, q in fake.queries if name == "profiles"] == ["select"]


def test_post_break_continues_streak_from_yesterday():
    def profile_executor(query: _FakeQuery):
        if query.method == "update":
            assert query.payload["daily_streak"] == 5
            return _profile_row(5, TODAY)
        return _profile_row(4, YESTERDAY)

    with _authenticated():
        _install_user_client(
            {
                "focus_sessions": lambda q: _session_row(q.payload),
                "profiles": profile_executor,
            }
        )
        res = client.post(
            "/api/focus-sessions",
            json={"duration_min": 45, "break_completed": True, "stretch_minutes": 5},
            headers=AUTH_HEADERS,
        )

    assert res.status_code == 201, res.text
    body = res.json()
    assert body["stretch_minutes"] == 5
    assert body["streak"]["daily_streak"] == 5
    assert body["streak"]["streak_updated"] is True


def test_post_break_resets_streak_after_gap():
    def profile_executor(query: _FakeQuery):
        if query.method == "update":
            assert query.payload["daily_streak"] == 1
            return _profile_row(1, TODAY)
        return _profile_row(9, TODAY - timedelta(days=3))

    with _authenticated():
        _install_user_client(
            {"focus_sessions": lambda q: _session_row(q.payload), "profiles": profile_executor}
        )
        res = client.post(
            "/api/focus-sessions",
            json={"duration_min": 45, "break_completed": True},
            headers=AUTH_HEADERS,
        )

    assert res.status_code == 201, res.text
    assert res.json()["streak"]["daily_streak"] == 1



def test_post_rejects_out_of_range_values():
    cases = [
        ({"duration_min": -1}, "duration_min"),
        ({"duration_min": 1441}, "duration_min"),
        ({"good_posture_pct": 100.5}, "good_posture_pct"),
        ({"good_posture_pct": -0.1}, "good_posture_pct"),
        ({"slouch_count": -1}, "slouch_count"),
        ({"stretch_minutes": -1}, "stretch_minutes"),
    ]
    with _authenticated():
        _install_user_client(
            {
                "focus_sessions": _must_not_run("focus_sessions"),
                "profiles": _must_not_run("profiles"),
            }
        )
        for overrides, field in cases:
            res = client.post(
                "/api/focus-sessions",
                json={"duration_min": 45, **overrides},
                headers=AUTH_HEADERS,
            )
            assert res.status_code == 422, f"{overrides} -> {res.text}"
            payload = res.json()
            assert payload["detail"] == "Data yang dikirim tidak valid."
            assert payload["errors"][0]["field"] == field


def test_post_rejects_missing_duration():
    with _authenticated():
        _install_user_client(
            {
                "focus_sessions": _must_not_run("focus_sessions"),
                "profiles": _must_not_run("profiles"),
            }
        )
        res = client.post("/api/focus-sessions", json={}, headers=AUTH_HEADERS)
    assert res.status_code == 422, res.text
    assert res.json()["errors"][0]["field"] == "duration_min"


def test_post_unknown_profile_returns_404():
    def session_executor(_query):
        raise APIError(
            {
                "message": (
                    'insert or update on table "focus_sessions" violates foreign key '
                    'constraint "focus_sessions_user_id_fkey"'
                ),
                "code": "23503",
            }
        )

    with _authenticated():
        _install_user_client(
            {"focus_sessions": session_executor, "profiles": _must_not_run("profiles")}
        )
        res = client.post(
            "/api/focus-sessions",
            json={"duration_min": 45, "break_completed": True},
            headers=AUTH_HEADERS,
        )
    assert res.status_code == 404, res.text
    assert "Profil pengguna tidak ditemukan" in res.json()["detail"]


def test_post_database_error_returns_503():
    def session_executor(_query):
        raise APIError({"message": "server error"})

    with _authenticated():
        _install_user_client(
            {"focus_sessions": session_executor, "profiles": _must_not_run("profiles")}
        )
        res = client.post("/api/focus-sessions", json={"duration_min": 45}, headers=AUTH_HEADERS)
    assert res.status_code == 503, res.text
    assert "Gagal menyimpan data" in res.json()["detail"]


def test_post_network_error_returns_503():
    def session_executor(_query):
        raise RuntimeError("connection reset by peer")

    with _authenticated():
        _install_user_client(
            {"focus_sessions": session_executor, "profiles": _must_not_run("profiles")}
        )
        res = client.post("/api/focus-sessions", json={"duration_min": 45}, headers=AUTH_HEADERS)
    assert res.status_code == 503, res.text
    assert "tidak dapat dihubungi" in res.json()["detail"]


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

