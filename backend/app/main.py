"""BYTAN API — Intelligent Course Registration Assistant.

Routes parse input, call one service and map the result; academic rules live in ``app.domain``.
"""

from __future__ import annotations

from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import api_router
from app.core.app_logging import configure_app_logging
from app.core.config import get_settings
from app.core.errors import BytanError
from app.core.session import assert_can_issue_sessions
from app.core.session_crypto import assert_sdu_session_key
from app.repositories.sdu_platform.http import close_shared_http
from app.schemas.common import ErrorDetail, ErrorResponse, HealthResponse

VERSION = "0.1.0"

DESCRIPTION = """
BYTAN helps an SDU student through course registration: it explains why a course is locked,
detects timetable conflicts, builds conflict-free timetables and ranks recommendations.

Every verdict comes with the reasons that produced it. BYTAN never submits a registration to the
live SDU portal.
""".strip()


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    yield
    close_shared_http()


def create_app() -> FastAPI:
    configure_app_logging()
    settings = get_settings()
    # Refuse to start production on the placeholder secret key rather than silently issuing
    # forgeable session cookies (app.core.session, CLAUDE.md §11).
    assert_can_issue_sessions(settings)
    assert_sdu_session_key(settings)

    app = FastAPI(
        title="BYTAN API",
        description=DESCRIPTION,
        version=VERSION,
        lifespan=lifespan,
        # A development aid, not something to expose in production.
        docs_url=None if settings.is_production else "/docs",
        redoc_url=None,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(BytanError)
    async def handle_bytan_error(_: Request, exc: BytanError) -> JSONResponse:
        """One place translates domain errors to HTTP, so routes stay free of error plumbing."""

        retry_after = getattr(exc, "retry_after", None)
        return JSONResponse(
            status_code=exc.status_code,
            content=ErrorResponse(
                error=ErrorDetail(code=exc.code, message=exc.message, details=exc.details)
            ).model_dump(),
            headers={"Retry-After": str(retry_after)} if retry_after else None,
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
        """FastAPI's default body echoes each error's ``input`` (the whole request body for a
        missing field), which would put a password into responses and logs."""

        errors = [{"loc": e["loc"], "msg": e["msg"], "type": e["type"]} for e in exc.errors()]
        return JSONResponse(status_code=422, content={"detail": errors})

    @app.get(
        "/health",
        response_model=HealthResponse,
        operation_id="health",
        tags=["meta"],
        summary="Liveness and configuration probe",
    )
    def health() -> HealthResponse:
        return HealthResponse(
            status="ok",
            environment=settings.bytan_env,
            data_source=settings.bytan_data_source,
            version=VERSION,
        )

    app.include_router(api_router)
    return app


app = create_app()
