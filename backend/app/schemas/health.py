"""Kontrak response health check."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: str = Field(examples=["ok"])
    service: str = Field(examples=["ErgoPulse API"])
    version: str = Field(examples=["1.0.0"])
    timestamp: datetime = Field(description="Waktu server dalam UTC")
    supabase: bool = Field(description="True jika kredensial Supabase sudah diisi di .env")
