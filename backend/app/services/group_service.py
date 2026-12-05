"""Logika Peer-Support & Streak Leaderboard — Fitur 7.

Murni logika + orkestrasi query Supabase (pola sama dengan streak_service).
Seluruh nama tabel/kolom mengikuti docs/schema.md: groups, group_members,
profiles, exercise_logs, focus_sessions, dan view weekly_leaderboard_view.

Query berjalan lewat client service-role (setelah JWT pengguna diverifikasi di
core/auth.py), sesuai catatan RLS docs/schema.md §4: INSERT ke groups tidak punya
policy khusus dan agregasi leaderboard membaca data lintas anggota satu grup.
"""

from __future__ import annotations

import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException, status
from fastapi.concurrency import run_in_threadpool
from postgrest.exceptions import APIError
from supabase import Client

from app.core.db_errors import DB_DOWN, storage_error

_TABLE_GROUPS = "groups"
_TABLE_MEMBERS = "group_members"
_TABLE_PROFILES = "profiles"
_TABLE_EXERCISE = "exercise_logs"
_TABLE_FOCUS = "focus_sessions"
_VIEW_LEADERBOARD = "weekly_leaderboard_view"

_WEEKLY_WINDOW_DAYS = 7
# CHECK docs/schema.md: invite_code varchar(6) ~ '^[A-Z0-9]{6}$'.
_CODE_PATTERN = re.compile(r"^[A-Z0-9]{6}$")
# Huruf/angka tanpa pasangan mirip (0/O, 1/I) agar kode mudah dibaca/diktasi;
# hasil tetap memenuhi CHECK regex di atas.
_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
_MAX_CODE_ATTEMPTS = 5


def is_valid_invite_code(code: str) -> bool:
    """True jika kode sudah 6 karakter A-Z0-9 (normalized)."""
    return bool(_CODE_PATTERN.fullmatch(code))


def generate_invite_code() -> str:
    """Kode undangan 6 karakter acak (mis. ERG94X) via secrets, bukan random."""
    return "".join(secrets.choice(_CODE_ALPHABET) for _ in range(6))


async def _run_db(query_factory: Any) -> Any:
    """Jalankan query sync Supabase di threadpool + terjemahan error standar."""
    try:
        return await run_in_threadpool(query_factory)
    except APIError as exc:
        raise storage_error(exc) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=DB_DOWN
        ) from exc


async def _count_members(supabase: Client, group_id: str) -> int:
    response = await _run_db(
        lambda: supabase.table(_TABLE_MEMBERS)
        .select("id", count="exact")
        .eq("group_id", group_id)
        .execute()
    )
    return int(getattr(response, "count", 0) or 0)



async def create_group(supabase: Client, name: str, user_id: str) -> tuple[dict[str, Any], int]:
    """Buat grup + masukkan pembuat sebagai anggota pertama.

    Kode unik diberi ulang bila tabrakan (23505), maksimal 5 percobaan.
    Mengembalikan ``(baris_grup, jumlah_anggota)``.
    """
    last_error: APIError | None = None
    for _ in range(_MAX_CODE_ATTEMPTS):
        code = generate_invite_code()
        try:
            response = await run_in_threadpool(
                lambda code=code: supabase.table(_TABLE_GROUPS)
                .insert({"name": name, "invite_code": code, "created_by": user_id})
                .select("*")
                .single()
                .execute()
            )
        except APIError as exc:
            if str(exc.code or "") == "23505":  # UNIQUE invite_code — coba kode lain
                last_error = exc
                continue
            raise storage_error(exc) from exc
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=DB_DOWN
            ) from exc

        group_row = response.data
        if not group_row:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Gagal membuat grup: database tidak mengembalikan data.",
            )
        await _run_db(
            lambda: supabase.table(_TABLE_MEMBERS)
            .insert({"group_id": group_row["id"], "user_id": user_id})
            .execute()
        )
        return group_row, 1

    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Gagal membuat kode grup unik. Coba beberapa saat lagi.",
    ) from last_error


async def find_group_by_code(supabase: Client, code: str) -> dict[str, Any] | None:
    """Cari grup berdasarkan invite_code; None bila tidak ada."""
    response = await _run_db(
        lambda: supabase.table(_TABLE_GROUPS)
        .select("*")
        .eq("invite_code", code)
        .limit(1)
        .execute()
    )
    rows = response.data or []
    return rows[0] if rows else None


async def join_group(
    supabase: Client, user_id: str, code: str
) -> tuple[dict[str, Any], int, bool]:
    """Gabung pengguna ke grup dengan kode terverifikasi.

    Aturan 1 user = 1 grup aktif (group_members.user_id UNIQUE):
    - sudah di grup ini           -> 400, tidak ada perubahan.
    - di grup lain                -> keanggotaan lama dihapus lalu pindah (switch).
    - belum tergabung di mana pun -> langsung masuk.
    Mengembalikan ``(baris_grup, jumlah_anggota, switched)``.
    """
    group_row = await find_group_by_code(supabase, code)
    if group_row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Kode grup tidak ditemukan. Periksa kembali kode undangan Anda.",
        )
    group_id = group_row["id"]

    membership = await _run_db(
        lambda: supabase.table(_TABLE_MEMBERS)
        .select("group_id")
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    rows = membership.data or []
    switched = False
    if rows:
        current_group_id = rows[0]["group_id"]
        if current_group_id == group_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Anda sudah tergabung di grup ini.",
            )
        # Pindah grup: hapus baris lama lalu masukkan yang baru (docs/schema.md §ERD).
        await _run_db(
            lambda: supabase.table(_TABLE_MEMBERS).delete().eq("user_id", user_id).execute()
        )
        switched = True

    await _run_db(
        lambda: supabase.table(_TABLE_MEMBERS)
        .insert({"group_id": group_id, "user_id": user_id})
        .execute()
    )
    return group_row, await _count_members(supabase, group_id), switched


def _entry(row: dict[str, Any], rank: int) -> dict[str, Any]:
    return {
        "rank": rank,
        "user_id": str(row["user_id"]),
        "full_name": str(row.get("full_name") or "Pengguna ErgoPulse"),
        "daily_streak": int(row.get("daily_streak") or 0),
        "weekly_met": round(float(row.get("weekly_met") or 0), 2),
        "weekly_stretch_min": round(float(row.get("weekly_stretch_min") or 0), 2),
    }


def _sort_entries(entries: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Urutan view: weekly_met DESC, weekly_stretch_min DESC, daily_streak DESC."""
    entries.sort(
        key=lambda e: (e["weekly_met"], e["weekly_stretch_min"], e["daily_streak"]),
        reverse=True,
    )
    for index, entry in enumerate(entries, start=1):
        entry["rank"] = index
    return entries


async def _leaderboard_from_view(supabase: Client, group_id: str) -> list[dict[str, Any]]:
    """Baca view weekly_leaderboard_view; APIError diserahkan ke get_leaderboard."""
    response = await run_in_threadpool(
        lambda: supabase.table(_VIEW_LEADERBOARD)
        .select("user_id, full_name, daily_streak, weekly_met, weekly_stretch_min")
        .eq("group_id", group_id)
        .order("weekly_met", desc=True)
        .order("weekly_stretch_min", desc=True)
        .order("daily_streak", desc=True)
        .execute()
    )
    return [_entry(row, index) for index, row in enumerate(response.data or [], start=1)]


async def _leaderboard_fallback(supabase: Client, group_id: str) -> list[dict[str, Any]]:
    """Agregasi manual bila view belum dibuat — hasil & urutan sama dengan view.

    Jendela 7 hari terakhir sama persis dengan definisi weekly_leaderboard_view.
    """
    members = await _run_db(
        lambda: supabase.table(_TABLE_MEMBERS)
        .select("user_id")
        .eq("group_id", group_id)
        .execute()
    )
    user_ids = [row["user_id"] for row in (members.data or [])]
    if not user_ids:
        return []

    cutoff = (datetime.now(timezone.utc) - timedelta(days=_WEEKLY_WINDOW_DAYS)).isoformat()

    def _aggregate() -> tuple[Any, Any, Any]:
        return (
            supabase.table(_TABLE_PROFILES)
            .select("id, full_name, daily_streak")
            .in_("id", user_ids)
            .execute(),
            supabase.table(_TABLE_EXERCISE)
            .select("user_id, met_minutes")
            .in_("user_id", user_ids)
            .gte("created_at", cutoff)
            .execute(),
            supabase.table(_TABLE_FOCUS)
            .select("user_id, stretch_minutes")
            .in_("user_id", user_ids)
            .gte("created_at", cutoff)
            .execute(),
        )

    profiles, exercises, focuses = await _run_db(_aggregate)

    profile_by_id = {row["id"]: row for row in (profiles.data or [])}
    met_by_user: dict[str, float] = {}
    for row in exercises.data or []:
        met_by_user[row["user_id"]] = met_by_user.get(row["user_id"], 0.0) + float(
            row.get("met_minutes") or 0
        )
    stretch_by_user: dict[str, float] = {}
    for row in focuses.data or []:
        stretch_by_user[row["user_id"]] = stretch_by_user.get(row["user_id"], 0.0) + float(
            row.get("stretch_minutes") or 0
        )

    entries = [
        _entry(
            {
                "user_id": user_id,
                "full_name": profile_by_id.get(user_id, {}).get("full_name"),
                "daily_streak": profile_by_id.get(user_id, {}).get("daily_streak"),
                "weekly_met": met_by_user.get(user_id, 0.0),
                "weekly_stretch_min": stretch_by_user.get(user_id, 0.0),
            },
            0,
        )
        for user_id in user_ids
    ]
    return _sort_entries(entries)


async def get_leaderboard(supabase: Client, group_row: dict[str, Any]) -> list[dict[str, Any]]:
    """Papan peringkat mingguan grup dari view, dengan fallback agregasi manual.

    Fallback menangani view yang belum dibuat di Supabase (error 42P01) sehingga
    endpoint tetap 200, bukan 500.
    """
    try:
        return await _leaderboard_from_view(supabase, group_row["id"])
    except APIError as exc:
        is_missing_view = str(exc.code or "") == "42P01" or "does not exist" in (
            exc.message or ""
        ).lower()
        if not is_missing_view:
            raise storage_error(exc) from exc
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=DB_DOWN
        ) from exc
    return await _leaderboard_fallback(supabase, group_row["id"])
