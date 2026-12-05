"""Self-check Fitur 7 (Peer-Support & Streak Leaderboard).

Jalankan salah satu:
    python -m pytest tests/test_feature7.py -q
    python tests/test_feature7.py
"""

from __future__ import annotations

import os
import re
import sys
from contextlib import contextmanager
from datetime import datetime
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

from app.core.supabase import get_admin_client  # noqa: E402
from app.main import app  # noqa: E402
from app.schemas.group import GroupCreateRequest, JoinGroupRequest  # noqa: E402
from app.services.group_service import generate_invite_code, is_valid_invite_code  # noqa: E402

client = TestClient(app)

USER_ID = "11111111-1111-1111-1111-111111111111"
GROUP_ID = "33333333-3333-3333-3333-333333333333"
OTHER_GROUP_ID = "44444444-4444-4444-4444-444444444444"
AUTH_HEADERS = {"Authorization": "Bearer test-token"}
NOW = "2026-12-05T10:00:00+00:00"

_TABLES = (
    "groups",
    "group_members",
    "profiles",
    "exercise_logs",
    "focus_sessions",
    "weekly_leaderboard_view",
)


class _FakeAuth:
    def __init__(self, handler):
        self._handler = handler

    def get_user(self, jwt: str):
        return self._handler(jwt)


class _FakeResult:
    def __init__(self, data, count=None):
        self.data = data
        self.count = count


class _FakeQuery:
    """Replika chain supabase-py: insert/update/select/delete + eq/in_/gte/order/limit."""

    def __init__(self, executor):
        self._executor = executor
        self.method = "select"
        self.payload = None
        self.orders: list[tuple] = []
        self.filters: list[tuple] = []

    def insert(self, payload):
        self.method = "insert"
        self.payload = payload
        return self

    def update(self, payload):
        self.method = "update"
        self.payload = payload
        return self

    def delete(self):
        self.method = "delete"
        return self

    def select(self, *args, **kwargs):
        return self

    def single(self):
        return self

    def eq(self, column, value):
        self.filters.append(("eq", column, value))
        return self

    def in_(self, column, values):
        self.filters.append(("in_", column, values))
        return self

    def gte(self, column, value):
        self.filters.append(("gte", column, value))
        return self

    def order(self, column, **kwargs):
        self.orders.append((column, kwargs.get("desc", False)))
        return self

    def limit(self, *_args, **_kwargs):
        return self

    def execute(self):
        result = self._executor(self)
        data, count = result if isinstance(result, tuple) else (result, None)
        if isinstance(data, list) and self.orders:
            # Emulasi PostgREST: terapkan .order() multi-kolom (stabil, urut terbalik).
            for column, desc in reversed(self.orders):
                data = sorted(data, key=lambda r: r.get(column) or 0, reverse=desc)
        return _FakeResult(data, count)


class _FakeSupabase:
    """Pengganti client service-role: auth verifier + satu executor per tabel."""

    def __init__(self, executors: dict):
        self.auth = _FakeAuth(self._ok_user)
        self._executors = executors
        self.queries: list[tuple[str, _FakeQuery]] = []

    @staticmethod
    def _ok_user(_jwt: str):
        user = SimpleNamespace(
            id=USER_ID,
            email="demo@ergopulse.id",
            user_metadata={"full_name": "Demo User"},
        )
        return SimpleNamespace(user=user)

    def table(self, name: str):
        assert name in _TABLES, f"Tabel tak terduga: {name}"
        query = _FakeQuery(self._executors[name])
        self.queries.append((name, query))
        return query


@contextmanager
def _authenticated(executors: dict):
    """Override client service-role: JWT apa pun dianggap pengguna demo."""
    fake = _FakeSupabase(executors)
    app.dependency_overrides[get_admin_client] = lambda: fake
    try:
        yield fake
    finally:
        app.dependency_overrides.clear()


def _group_row(invite_code: str = "ERG94X", group_id: str = GROUP_ID) -> dict:
    return {
        "id": group_id,
        "name": "Tim Skripsi TI UIR",
        "invite_code": invite_code,
        "created_by": USER_ID,
        "created_at": NOW,
    }


# ============================ Unit: kode & validasi ============================


def test_invite_code_matches_schema_regex():
    for _ in range(200):
        code = generate_invite_code()
        assert re.fullmatch(r"[A-Z0-9]{6}", code), code
        assert is_valid_invite_code(code)
    assert len({generate_invite_code() for _ in range(100)}) > 1  # tidak deterministik
    assert not is_valid_invite_code("ERG94")  # 5 karakter
    assert not is_valid_invite_code("ERG94XX")  # 7 karakter
    assert not is_valid_invite_code("ERG-94")  # karakter di luar A-Z0-9


def test_join_request_normalizes_lowercase_code():
    assert JoinGroupRequest(invite_code="erg94x").invite_code == "ERG94X"
    assert JoinGroupRequest(invite_code="  erg94x  ").invite_code == "ERG94X"


def test_create_request_rejects_short_name():
    try:
        GroupCreateRequest(name="A")
    except ValidationError as exc:
        assert exc.errors()[0]["type"] == "string_too_short"
    else:
        raise AssertionError("nama 1 karakter harus ditolak (CHECK char_length >= 2)")


def test_create_request_strips_and_caps_name():
    assert GroupCreateRequest(name="  Tim UIR  ").name == "Tim UIR"
    try:
        GroupCreateRequest(name="x" * 81)
    except ValidationError:
        pass
    else:
        raise AssertionError("nama > 80 karakter harus ditolak")


# ============================ HTTP: POST /api/groups ============================


def test_create_group_requires_bearer_token():
    res = client.post("/api/groups", json={"name": "Tim UIR"})
    assert res.status_code == 401, res.text
    assert "Token tidak ditemukan" in res.json()["detail"]


def test_create_group_success():
    inserted = {}

    def groups_executor(query: _FakeQuery):
        assert query.method == "insert"
        inserted["group"] = query.payload
        return _group_row(query.payload["invite_code"])

    def members_executor(query: _FakeQuery):
        assert query.method == "insert"
        inserted["member"] = query.payload
        return {"id": "m1", **query.payload}

    with _authenticated({"groups": groups_executor, "group_members": members_executor}) as fake:
        res = client.post(
            "/api/groups", json={"name": "  Tim Skripsi TI UIR  "}, headers=AUTH_HEADERS
        )

    assert res.status_code == 201, res.text
    body = res.json()
    assert re.fullmatch(r"[A-Z0-9]{6}", body["invite_code"])
    assert body["name"] == "Tim Skripsi TI UIR"
    assert body["invite_code"] == body["invite_code"].upper()
    assert body["member_count"] == 1
    assert datetime.fromisoformat(body["created_at"].replace("Z", "+00:00")) == datetime.fromisoformat(NOW)
    # Kolom persis schema.md; id & created_at diisi default DB.
    assert inserted["group"]["name"] == "Tim Skripsi TI UIR"
    assert inserted["group"]["created_by"] == USER_ID
    assert inserted["member"] == {"group_id": GROUP_ID, "user_id": USER_ID}
    assert [(n, q.method) for n, q in fake.queries] == [
        ("groups", "insert"),
        ("group_members", "insert"),
    ]


def test_create_group_rejects_invalid_name_without_db():
    def _reject(_query):
        raise AssertionError("DB tidak boleh di-query")

    with _authenticated({"groups": _reject, "group_members": _reject}):
        for bad in ("", "A", "x" * 81):
            res = client.post("/api/groups", json={"name": bad}, headers=AUTH_HEADERS)
            assert res.status_code == 422, f"{bad!r} -> {res.text}"
            payload = res.json()
            assert payload["detail"] == "Data yang dikirim tidak valid."
            assert payload["errors"]


def test_create_group_retries_on_code_collision():
    attempts = {"n": 0}

    def groups_executor(query: _FakeQuery):
        assert query.method == "insert"
        attempts["n"] += 1
        if attempts["n"] == 1:
            raise APIError(
                {
                    "message": 'duplicate key value violates unique constraint "groups_invite_code_key"',
                    "code": "23505",
                }
            )
        return _group_row(query.payload["invite_code"])

    with _authenticated(
        {"groups": groups_executor, "group_members": lambda q: {"id": "m1", **q.payload}}
    ):
        res = client.post("/api/groups", json={"name": "Tim UIR"}, headers=AUTH_HEADERS)

    assert res.status_code == 201, res.text
    assert attempts["n"] == 2  # kode pertama tabrakan, kode kedua sukses


def test_create_group_db_error_returns_503():
    def groups_executor(_query):
        raise APIError({"message": "server error"})

    with _authenticated({"groups": groups_executor, "group_members": lambda q: None}):
        res = client.post("/api/groups", json={"name": "Tim UIR"}, headers=AUTH_HEADERS)
    assert res.status_code == 503, res.text
    assert "Gagal menyimpan data" in res.json()["detail"]


# ============================ HTTP: POST /api/groups/join ============================


def test_join_requires_bearer_token():
    res = client.post("/api/groups/join", json={"invite_code": "ERG94X"})
    assert res.status_code == 401, res.text
    assert "Token tidak ditemukan" in res.json()["detail"]


def test_join_wrong_code_returns_404():
    with _authenticated({"groups": lambda q: [], "group_members": _reject_queries}):
        res = client.post("/api/groups/join", json={"invite_code": "ZZZZZZ"}, headers=AUTH_HEADERS)
    assert res.status_code == 404, res.text
    assert "Kode grup tidak ditemukan" in res.json()["detail"]


def _reject_queries(_query):
    raise AssertionError(f"Query tak terduga: {_query.method}")


def test_join_malformed_code_returns_422():
    def _reject(_query):
        raise AssertionError("DB tidak boleh di-query untuk kode tidak valid")

    with _authenticated({"groups": _reject, "group_members": _reject}):
        for bad in ("ERG94", "ERG94XX", "ERG-94", "erg 94"):
            res = client.post("/api/groups/join", json={"invite_code": bad}, headers=AUTH_HEADERS)
            assert res.status_code == 422, f"{bad!r} -> {res.text}"
            assert "6 karakter" in res.json()["detail"]


def test_join_success_normalizes_code_and_counts_members():
    seen_code = {}

    def groups_executor(query: _FakeQuery):
        assert query.method == "select"
        seen_code["value"] = query.filters[0][2]
        return [_group_row()]

    def members_executor(query: _FakeQuery):
        if query.method == "select":
            return [], 3  # belum tergabung; count="exact" -> 3 anggota
        assert query.method == "insert"
        assert query.payload == {"group_id": GROUP_ID, "user_id": USER_ID}
        return {"id": "m1", **query.payload}

    with _authenticated({"groups": groups_executor, "group_members": members_executor}):
        res = client.post("/api/groups/join", json={"invite_code": "erg94x"}, headers=AUTH_HEADERS)

    assert res.status_code == 200, res.text
    body = res.json()
    assert seen_code["value"] == "ERG94X"  # lowercase dinormalisasi sebelum lookup
    assert body == {
        "group_id": GROUP_ID,
        "group_name": "Tim Skripsi TI UIR",
        "invite_code": "ERG94X",
        "member_count": 3,
        "switched": False,
    }


def test_join_same_group_returns_400_without_change():
    def members_executor(query: _FakeQuery):
        assert query.method == "select"
        return [{"group_id": GROUP_ID}]

    with _authenticated({"groups": lambda q: [_group_row()], "group_members": members_executor}):
        res = client.post("/api/groups/join", json={"invite_code": "ERG94X"}, headers=AUTH_HEADERS)

    assert res.status_code == 400, res.text
    assert "sudah tergabung di grup ini" in res.json()["detail"]


def test_join_other_group_switches_membership():
    calls: list[tuple[str, str]] = []
    state = {"inserted": False}

    def groups_executor(query: _FakeQuery):
        assert query.filters[0][2] == "ERG94X"
        return [_group_row()]  # grup tujuan berbeda dari grup lama

    def members_executor(query: _FakeQuery):
        calls.append((query.method, query.payload))
        if query.method == "select":
            if not state["inserted"]:
                return [{"group_id": OTHER_GROUP_ID}]  # anggota grup lama
            return [], 5  # count="exact" -> 5 anggota
        if query.method == "delete":
            return []
        assert query.method == "insert"
        state["inserted"] = True
        return {"id": "m1", **query.payload}

    with _authenticated({"groups": groups_executor, "group_members": members_executor}):
        res = client.post("/api/groups/join", json={"invite_code": "ERG94X"}, headers=AUTH_HEADERS)

    assert res.status_code == 200, res.text
    body = res.json()
    assert body["switched"] is True
    assert body["member_count"] == 5
    # Urutan wajib: cek keanggotaan -> hapus lama -> masukkan baru -> hitung anggota.
    assert [(m, p) for m, p in calls] == [
        ("select", None),
        ("delete", None),
        ("insert", {"group_id": GROUP_ID, "user_id": USER_ID}),
        ("select", None),
    ]


# ============================ HTTP: GET leaderboard ============================


def test_leaderboard_requires_bearer_token():
    res = client.get("/api/groups/ERG94X/leaderboard")
    assert res.status_code == 401, res.text
    assert "Token tidak ditemukan" in res.json()["detail"]


def test_leaderboard_unknown_code_returns_404():
    with _authenticated({"groups": lambda q: [], "weekly_leaderboard_view": _reject_queries}):
        res = client.get("/api/groups/ZZZZZZ/leaderboard", headers=AUTH_HEADERS)
    assert res.status_code == 404, res.text
    assert "Kode grup tidak ditemukan" in res.json()["detail"]


def test_leaderboard_malformed_code_returns_422():
    def _reject(_query):
        raise AssertionError("DB tidak boleh di-query untuk kode tidak valid")

    with _authenticated({"groups": _reject, "weekly_leaderboard_view": _reject}):
        for bad in ("ERG94", "ERG94XX", "erg-94"):
            res = client.get(f"/api/groups/{bad}/leaderboard", headers=AUTH_HEADERS)
            assert res.status_code == 422, f"{bad} -> {res.text}"
            assert "6 karakter" in res.json()["detail"]


def test_leaderboard_success_sorted_and_ranked():
    def view_executor(query: _FakeQuery):
        assert query.filters == [("eq", "group_id", GROUP_ID)]
        # Query wajib mengurutkan sesuai definisi view schema.md.
        assert query.orders == [
            ("weekly_met", True),
            ("weekly_stretch_min", True),
            ("daily_streak", True),
        ]
        # Sengaja tidak terurut — urutan final ditentukan query .order().
        return [
            {"user_id": "aaaa", "full_name": "Andi", "daily_streak": 1,
             "weekly_met": 35.0, "weekly_stretch_min": 6},
            {"user_id": "bbbb", "full_name": "Budi", "daily_streak": 5,
             "weekly_met": 50.0, "weekly_stretch_min": 3},
            {"user_id": "cccc", "full_name": "Citra", "daily_streak": 3,
             "weekly_met": 35.0, "weekly_stretch_min": 9},
        ]

    with _authenticated({"groups": lambda q: [_group_row()], "weekly_leaderboard_view": view_executor}):
        res = client.get("/api/groups/erg94x/leaderboard", headers=AUTH_HEADERS)

    assert res.status_code == 200, res.text
    body = res.json()
    assert body["group"]["id"] == GROUP_ID
    assert body["group"]["name"] == "Tim Skripsi TI UIR"
    assert body["group"]["invite_code"] == "ERG94X"
    assert body["total_members"] == 3
    assert body["generated_at"]
    # Budi (MET 50) juara 1; Citra menang dari Andi lewat tie-break menit peregangan.
    assert [
        (e["rank"], e["user_id"], e["weekly_met"], e["weekly_stretch_min"])
        for e in body["entries"]
    ] == [
        (1, "bbbb", 50.0, 3.0),
        (2, "cccc", 35.0, 9.0),
        (3, "aaaa", 35.0, 6.0),
    ]
    assert [e["daily_streak"] for e in body["entries"]] == [5, 3, 1]


def test_leaderboard_empty_group_returns_empty_entries():
    with _authenticated({"groups": lambda q: [_group_row()], "weekly_leaderboard_view": lambda q: []}):
        res = client.get("/api/groups/ERG94X/leaderboard", headers=AUTH_HEADERS)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["entries"] == []
    assert body["total_members"] == 0


def test_leaderboard_falls_back_when_view_missing():
    def view_executor(_query):
        raise APIError(
            {"message": 'relation "public.weekly_leaderboard_view" does not exist', "code": "42P01"}
        )

    def members_executor(query: _FakeQuery):
        assert query.method == "select"
        return [{"user_id": "aaaa"}, {"user_id": "bbbb"}]

    def profiles_executor(query: _FakeQuery):
        assert ("in_", "id", ["aaaa", "bbbb"]) in query.filters
        return [
            {"id": "aaaa", "full_name": "Andi", "daily_streak": 2},
            {"id": "bbbb", "full_name": "Budi", "daily_streak": 4},
        ]

    def exercises_executor(query: _FakeQuery):
        assert ("in_", "user_id", ["aaaa", "bbbb"]) in query.filters
        assert any(f[0] == "gte" and f[1] == "created_at" for f in query.filters)
        return [
            {"user_id": "aaaa", "met_minutes": 15.0},
            {"user_id": "aaaa", "met_minutes": 20.0},
            {"user_id": "bbbb", "met_minutes": 50.0},
        ]

    def focus_executor(query: _FakeQuery):
        assert ("in_", "user_id", ["aaaa", "bbbb"]) in query.filters
        return [
            {"user_id": "aaaa", "stretch_minutes": 3},
            {"user_id": "bbbb", "stretch_minutes": 6},
        ]

    with _authenticated(
        {
            "groups": lambda q: [_group_row()],
            "weekly_leaderboard_view": view_executor,
            "group_members": members_executor,
            "profiles": profiles_executor,
            "exercise_logs": exercises_executor,
            "focus_sessions": focus_executor,
        }
    ):
        res = client.get("/api/groups/ERG94X/leaderboard", headers=AUTH_HEADERS)

    assert res.status_code == 200, res.text
    body = res.json()
    # Budi (50 MET) juara 1; Andi 35 MET + 3 menit peregangan.
    assert [
        (e["rank"], e["user_id"], e["weekly_met"], e["weekly_stretch_min"], e["daily_streak"])
        for e in body["entries"]
    ] == [
        (1, "bbbb", 50.0, 6.0, 4),
        (2, "aaaa", 35.0, 3.0, 2),
    ]
    assert body["total_members"] == 2


def test_leaderboard_db_error_returns_503():
    def groups_executor(_query):
        raise APIError({"message": "server error"})

    with _authenticated({"groups": groups_executor, "weekly_leaderboard_view": _reject_queries}):
        res = client.get("/api/groups/ERG94X/leaderboard", headers=AUTH_HEADERS)
    assert res.status_code == 503, res.text
    assert "Gagal menyimpan data" in res.json()["detail"]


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
