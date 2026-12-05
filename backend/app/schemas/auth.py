"""Kontrak response auth."""

from __future__ import annotations

from pydantic import BaseModel, Field


class CurrentUser(BaseModel):
    id: str = Field(description="UUID pengguna dari Supabase Auth")
    email: str | None = Field(default=None, description="Email pengguna")
    full_name: str | None = Field(default=None, description="Nama lengkap dari user_metadata")


class ErrorResponse(BaseModel):
    detail: str = Field(examples=["Pesan error dalam Bahasa Indonesia"])
