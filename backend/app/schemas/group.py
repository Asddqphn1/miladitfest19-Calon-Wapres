"""Kontrak request/response Fitur 7 — Peer-Support & Streak Leaderboard.

Nama field mengikuti docs/schema.md (tabel groups, group_members, profiles,
exercise_logs, focus_sessions, dan view weekly_leaderboard_view).
"""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field, field_validator


class GroupCreateRequest(BaseModel):
    """Payload pembuatan grup; panjang nama = CHECK char_length(name) >= 2."""

    name: str = Field(
        ...,
        min_length=2,
        max_length=80,
        description="Nama grup (minimal 2 karakter, sesuai CHECK schema.md).",
        examples=["Tim Skripsi TI UIR"],
    )

    @field_validator("name", mode="before")
    @classmethod
    def _strip_name(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value


class JoinGroupRequest(BaseModel):
    """Payload gabung grup; kode dinormalisasi ke huruf kapital."""

    invite_code: str = Field(
        ...,
        min_length=1,
        max_length=20,
        description="Kode undangan 6 karakter (huruf kapital/angka), otomatis dinormalisasi.",
        examples=["ERG94X"],
    )

    @field_validator("invite_code", mode="before")
    @classmethod
    def _normalize_code(cls, value: object) -> object:
        return value.strip().upper() if isinstance(value, str) else value


class GroupSummary(BaseModel):
    """Ringkasan grup (tabel groups)."""

    id: str = Field(description="UUID grup.")
    name: str = Field(description="Nama grup.")
    invite_code: str = Field(description="Kode undangan unik 6 karakter untuk dibagikan.")
    created_at: datetime = Field(description="Waktu pembuatan grup (UTC).")


class GroupCreatedResponse(GroupSummary):
    """Respons 201 POST /api/groups — grup baru + pembuat otomatis jadi anggota."""

    member_count: int = Field(description="Jumlah anggota grup (1 = pembuat saja).")


class JoinGroupResponse(BaseModel):
    """Respons 200 POST /api/groups/join — grup yang baru diikuti."""

    group_id: str = Field(description="UUID grup.")
    group_name: str = Field(description="Nama grup.")
    invite_code: str = Field(description="Kode undangan grup (untuk dibagikan).")
    member_count: int = Field(description="Jumlah anggota grup setelah bergabung.")
    switched: bool = Field(
        description=(
            "True jika pengguna sebelumnya tergabung di grup lain dan keanggotaan "
            "lama dipindah ke grup ini (aturan 1 user = 1 grup aktif)."
        )
    )


class LeaderboardEntry(BaseModel):
    """Satu baris papan peringkat (view weekly_leaderboard_view + peringkat)."""

    rank: int = Field(description="Peringkat mulai dari 1 (penanda 3 besar di FE).")
    user_id: str = Field(description="UUID anggota.")
    full_name: str = Field(description="Nama tampilan anggota (profiles.full_name).")
    daily_streak: int = Field(description="Jumlah hari berturut-turut aktif.")
    weekly_met: float = Field(description="Total MET-menit 7 hari terakhir (exercise_logs).")
    weekly_stretch_min: float = Field(
        description="Total menit peregangan 7 hari terakhir (focus_sessions)."
    )


class LeaderboardResponse(BaseModel):
    """Respons 200 GET /api/groups/{code}/leaderboard."""

    group: GroupSummary
    total_members: int = Field(description="Jumlah anggota grup.")
    generated_at: datetime = Field(description="Waktu papan peringkat dihitung (UTC).")
    entries: list[LeaderboardEntry] = Field(
        description=(
            "Urut weekly_met DESC, lalu weekly_stretch_min DESC, lalu daily_streak DESC "
            "(sesuai definisi weekly_leaderboard_view)."
        )
    )
