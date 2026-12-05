"""Self-check Fitur 1 (fondasi FastAPI, CORS, health, auth).

Jalankan salah satu:
    python -m pytest tests/test_feature1.py -q
    python tests/test_feature1.py
"""

from __future__ import annotations

import os
import sys
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

# Nilai dummy agar dependency Supabase lolos konfigurasi tanpa memanggil jaringan.
os.environ.setdefault("SUPABASE_URL", "https://dummy-project.supabase.co")
os.environ.setdefault("SUPABASE_SERVICE_ROLE_KEY", "dummy-service-role-key")
os.environ.setdefault("CORS_ORIGINS", "http://localhost:5173")

from fastapi.testclient import TestClient  # noqa: E402
from supabase_auth.errors import AuthApiError, AuthInvalidJwtError, AuthRetryableError  # noqa: E402

from app.core.config import settings  # noqa: E402
from app.core.supabase import get_admin_client  # noqa: E402
from app.main import app  # noqa: E402

client = TestClient(app)


class _FakeAuth:
    def __init__(self, handler):
        self._handler = handler

    def get_user(self, jwt: str):
        return self._handler(jwt)


class _FakeSupabaseClient:
    def __init__(self, handler):
        self.auth = _FakeAuth(handler)


def test_health_ok():
    res = client.get("/health")
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["status"] == "ok"
    assert body["service"] == "ErgoPulse API"
    assert body["timestamp"]


def test_cors_preflight_from_local_frontend():
    res = client.options(
        "/health",
        headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET"},
    )
    assert res.status_code == 200, res.text
    assert res.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_cors_allows_vercel_subdomain():
    res = client.options(
        "/health",
        headers={"Origin": "https://ergopulse.vercel.app", "Access-Control-Request-Method": "GET"},
    )
    assert res.headers["access-control-allow-origin"] == "https://ergopulse.vercel.app"


def test_cors_blocks_unknown_origin():
    res = client.options(
        "/health",
        headers={"Origin": "https://evil.example.com", "Access-Control-Request-Method": "GET"},
    )
    assert "access-control-allow-origin" not in res.headers


def test_cors_blocks_nested_vercel_origin():
    res = client.options(
        "/health",
        headers={"Origin": "https://evil.com.vercel.app", "Access-Control-Request-Method": "GET"},
    )
    assert "access-control-allow-origin" not in res.headers


def test_me_requires_bearer_token():
    res = client.get("/api/auth/me")
    assert res.status_code == 401, res.text
    assert "Token tidak ditemukan" in res.json()["detail"]


def test_me_requires_bearer_token_even_when_unconfigured():
    original_key = settings.supabase_service_role_key
    settings.supabase_service_role_key = ""
    try:
        res = client.get("/api/auth/me")
        assert res.status_code == 401, res.text
        assert "Token tidak ditemukan" in res.json()["detail"]
    finally:
        settings.supabase_service_role_key = original_key


def test_me_returns_503_when_supabase_unconfigured():
    original_key = settings.supabase_service_role_key
    settings.supabase_service_role_key = ""
    try:
        res = client.get("/api/auth/me", headers={"Authorization": "Bearer dummy-token"})
        assert res.status_code == 503, res.text
        assert "Database belum dikonfigurasi" in res.json()["detail"]
    finally:
        settings.supabase_service_role_key = original_key


def test_me_valid_jwt():
    def _ok_user(jwt: str):
        assert jwt == "valid-token"
        user = SimpleNamespace(
            id="11111111-1111-1111-1111-111111111111",
            email="demo@ergopulse.id",
            user_metadata={"full_name": "Demo User"},
        )
        return SimpleNamespace(user=user)

    app.dependency_overrides[get_admin_client] = lambda: _FakeSupabaseClient(_ok_user)
    try:
        res = client.get("/api/auth/me", headers={"Authorization": "Bearer valid-token"})
        assert res.status_code == 200, res.text
        assert res.json() == {
            "id": "11111111-1111-1111-1111-111111111111",
            "email": "demo@ergopulse.id",
            "full_name": "Demo User",
        }
    finally:
        app.dependency_overrides.clear()


def test_me_invalid_jwt_returns_401():
    for exc in (
        AuthApiError("invalid jwt", 401, None),
        AuthInvalidJwtError("malformed jwt"),
    ):
        def _raise(_jwt: str, err=exc):
            raise err

        app.dependency_overrides[get_admin_client] = lambda handler=_raise: _FakeSupabaseClient(handler)
        try:
            res = client.get("/api/auth/me", headers={"Authorization": "Bearer bad-token"})
            assert res.status_code == 401, res.text
            assert "Sesi tidak valid" in res.json()["detail"]
        finally:
            app.dependency_overrides.clear()


def test_me_supabase_failure_returns_503():
    for exc in (
        AuthApiError("upstream error", 500, None),
        AuthRetryableError("timeout", 504),
    ):
        def _raise(_jwt: str, err=exc):
            raise err

        app.dependency_overrides[get_admin_client] = lambda handler=_raise: _FakeSupabaseClient(handler)
        try:
            res = client.get("/api/auth/me", headers={"Authorization": "Bearer any-token"})
            assert res.status_code == 503, res.text
            assert "Layanan autentikasi Supabase" in res.json()["detail"]
        finally:
            app.dependency_overrides.clear()


def test_http_errors_use_indonesian_messages():
    res_404 = client.get("/endpoint-tidak-ada")
    assert res_404.status_code == 404, res_404.text
    assert res_404.json()["detail"] == "Endpoint atau data tidak ditemukan."

    res_405 = client.post("/health")
    assert res_405.status_code == 405, res_405.text
    assert res_405.json()["detail"] == "Metode HTTP tidak diizinkan untuk endpoint ini."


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
