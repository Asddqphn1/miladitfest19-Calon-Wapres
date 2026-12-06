"""Manajemen environment variables untuk backend ErgoPulse."""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parents[2]
load_dotenv(BACKEND_DIR / ".env")

DEFAULT_CORS_ORIGINS = ["http://localhost:5173"]
# Semua subdomain produksi Vercel diizinkan (mis. https://ergopulse.vercel.app).
VERCEL_ORIGIN_REGEX = r"https://[a-zA-Z0-9-]+\.vercel\.app"


class Settings:
    """Konfigurasi aplikasi, dibaca sekali saat modul di-import."""

    def __init__(self) -> None:
        self.app_name: str = "ErgoPulse API"
        self.version: str = "1.0.0"
        self.supabase_url: str = (os.getenv("SUPABASE_URL") or "").strip().rstrip("/")
        self.supabase_service_role_key: str = (os.getenv("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
        self.gemini_api_key: str = (os.getenv("GEMINI_API_KEY") or "").strip()
        self.deepseek_api_key: str = (os.getenv("DEEPSEEK_API_KEY") or "").strip()
        self.deepseek_base_url: str = (
            os.getenv("DEEPSEEK_BASE_URL") or "https://api.deepseek.com"
        ).strip().rstrip("/")
        self.deepseek_model: str = (os.getenv("DEEPSEEK_MODEL") or "deepseek-chat").strip()
        self.cors_origins: list[str] = self._parse_origins(os.getenv("CORS_ORIGINS"))

    @staticmethod
    def _parse_origins(raw: str | None) -> list[str]:
        origins = [origin.strip().rstrip("/") for origin in (raw or "").split(",") if origin.strip()]
        return origins or DEFAULT_CORS_ORIGINS

    @property
    def supabase_configured(self) -> bool:
        return bool(self.supabase_url and self.supabase_service_role_key)

    @property
    def gemini_configured(self) -> bool:
        return bool(self.gemini_api_key)

    @property
    def deepseek_configured(self) -> bool:
        return bool(self.deepseek_api_key)


settings = Settings()
