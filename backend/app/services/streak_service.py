"""Logika daily streak — Fitur 4 (fungsi murni, mudah diuji)."""

from __future__ import annotations

from datetime import date, timedelta

# Catatan docs/schema.md: stretch_minutes "default 3 jika break selesai".
DEFAULT_STRETCH_MINUTES = 3


def next_streak(
    daily_streak: int,
    last_active_date: date | None,
    today: date,
) -> tuple[int, bool]:
    """Hitung nilai daily_streak berikutnya setelah menyelesaikan Active Break.

    Aturan:
    - last_active_date == today      : sudah aktif hari ini, streak tidak berubah.
    - last_active_date == kemarin    : streak + 1.
    - selainnya (pertama kali/putus): streak mulai dari 1.

    Mengembalikan ``(streak_baru, apakah_berubah)``.
    """
    if last_active_date == today:
        return daily_streak, False
    if last_active_date == today - timedelta(days=1):
        return daily_streak + 1, True
    return 1, True
