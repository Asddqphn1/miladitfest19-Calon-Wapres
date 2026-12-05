"""Entry point FastAPI — ErgoPulse API (Fitur 1: fondasi, CORS, health, auth)."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core import errors
from app.core.config import VERCEL_ORIGIN_REGEX, settings
from app.routers import ai_coach, auth, exercises, groups, lbp, sessions
from app.schemas.auth import ErrorResponse
from app.schemas.health import HealthResponse

app = FastAPI(
    title=settings.app_name,
    version=settings.version,
    description=(
        "Backend ErgoPulse — Smart Ergonomic Study/Work Companion. "
        "Fondasi Fitur 1: CORS frontend, verifikasi JWT Supabase, dan health check. "
        "Fitur 2: skrining baseline & kalkulator risiko LBP (POST /api/lbp-assessments). "
        "Fitur 5: AI Ergonomic Coach (POST /api/ai-coach) dengan fallback rule-based. "
        "Fitur 6: katalog Micro-Exercise & MET tracker (POST /api/exercise-logs). "
        "Fitur 7: Peer-Support & Streak Leaderboard (POST /api/groups, "
        "POST /api/groups/join, GET /api/groups/{code}/leaderboard)."
    ),
)

# CORS: origin frontend lokal + domain produksi Vercel (semua subdomain).
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=VERCEL_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept", "Origin", "X-Requested-With"],
)

errors.register_error_handlers(app)
app.include_router(auth.router)
app.include_router(lbp.router)
app.include_router(sessions.router)
app.include_router(ai_coach.router)
app.include_router(exercises.router)
app.include_router(groups.router)


@app.get("/", tags=["Health"], summary="Info API")
async def root() -> dict[str, str]:
    return {"service": settings.app_name, "docs": "/docs", "health": "/health"}


@app.get(
    "/health",
    response_model=HealthResponse,
    tags=["Health"],
    summary="Health check server",
    description=(
        "Dipakai frontend untuk memastikan API hidup (kriteria Fitur 1) "
        "dan untuk keep-alive ping sebelum demo."
    ),
    responses={200: {"model": HealthResponse}, 500: {"model": ErrorResponse}},
)
async def health() -> HealthResponse:
    return HealthResponse(
        status="ok",
        service=settings.app_name,
        version=settings.version,
        timestamp=datetime.now(timezone.utc),
        supabase=settings.supabase_configured,
    )
