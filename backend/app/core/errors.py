"""Handler error global: seluruh pesan error dalam Bahasa Indonesia."""

from __future__ import annotations

from http import HTTPStatus
import logging

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger("ergopulse")

_HTTP_MESSAGES = {
    status.HTTP_400_BAD_REQUEST: "Permintaan tidak valid.",
    status.HTTP_401_UNAUTHORIZED: "Sesi tidak valid. Silakan login kembali.",
    status.HTTP_403_FORBIDDEN: "Anda tidak memiliki akses ke resource ini.",
    status.HTTP_404_NOT_FOUND: "Endpoint atau data tidak ditemukan.",
    status.HTTP_405_METHOD_NOT_ALLOWED: "Metode HTTP tidak diizinkan untuk endpoint ini.",
    422: "Data yang dikirim tidak valid.",
    status.HTTP_429_TOO_MANY_REQUESTS: "Terlalu banyak permintaan. Coba lagi nanti.",
    status.HTTP_503_SERVICE_UNAVAILABLE: "Layanan sedang tidak tersedia. Coba lagi nanti.",
}

_VALIDATION_MESSAGES = {
    "missing": "wajib diisi",
    "string_too_short": "terlalu pendek",
    "string_too_long": "terlalu panjang",
    "greater_than_equal": "harus lebih besar atau sama dengan {ge}",
    "less_than_equal": "harus lebih kecil atau sama dengan {le}",
    "greater_than": "harus lebih besar dari {gt}",
    "less_than": "harus lebih kecil dari {lt}",
    "int_parsing": "harus berupa angka bulat",
    "float_parsing": "harus berupa angka",
    "decimal_parsing": "harus berupa angka",
    "decimal_max_places": "maksimal {decimal_places} angka di belakang koma",
    "decimal_max_digits": "maksimal {max_digits} digit",
    "finite_number": "harus berupa angka yang valid",
    "literal_error": "harus salah satu dari: {expected}",
    "bool_parsing": "harus berupa true atau false",
    "uuid_parsing": "harus berupa UUID yang valid",
    "json_invalid": "bukan JSON yang valid",
}


def _translate(errors: list[dict]) -> list[dict]:
    translated: list[dict] = []
    for error in errors:
        field = ".".join(str(part) for part in error.get("loc", []) if part != "body") or "body"
        message = _VALIDATION_MESSAGES.get(error.get("type", ""), error.get("msg", "tidak valid"))
        try:
            message = message.format(**(error.get("ctx") or {}))
        except (KeyError, IndexError):
            pass
        translated.append({"field": field, "message": message})
    return translated


def _default_http_phrase(status_code: int) -> str | None:
    try:
        return HTTPStatus(status_code).phrase
    except ValueError:
        return None


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(RequestValidationError)
    async def validation_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
        return JSONResponse(
            status_code=422,
            content={"detail": "Data yang dikirim tidak valid.", "errors": _translate(exc.errors())},
        )

    @app.exception_handler(StarletteHTTPException)
    async def http_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        default_phrase = _default_http_phrase(exc.status_code)
        if isinstance(exc.detail, str) and exc.detail and exc.detail != default_phrase:
            detail = exc.detail
        else:
            detail = _HTTP_MESSAGES.get(exc.status_code, "Terjadi kesalahan pada permintaan.")
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": detail},
            headers=getattr(exc, "headers", None),
        )

    @app.exception_handler(Exception)
    async def unhandled_handler(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled error pada %s %s", request.method, request.url.path)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"detail": "Terjadi kesalahan internal pada server. Silakan coba lagi."},
        )
