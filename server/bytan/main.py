import importlib
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from bytan.config import settings

ROUTERS = ["auth", "me", "courses", "plan", "chats", "sdu"]


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings().check()
    yield


def create_app() -> FastAPI:
    app = FastAPI(title="BYTAN", version="2.0.0", lifespan=lifespan)
    for name in ROUTERS:
        try:
            module = importlib.import_module(f"bytan.routes.{name}")
        except ModuleNotFoundError as error:
            if error.name != f"bytan.routes.{name}":
                raise
            continue
        app.include_router(module.router)

    # Every error leaves as the flat ApiError shape the frontend reads: {"error", "message"}.
    @app.exception_handler(HTTPException)
    async def http_error(_: Request, exc: HTTPException) -> JSONResponse:
        body = exc.detail if isinstance(exc.detail, dict) else {"error": "http_error", "message": str(exc.detail)}
        return JSONResponse(body, status_code=exc.status_code, headers=exc.headers)

    @app.exception_handler(RequestValidationError)
    async def invalid(_: Request, exc: RequestValidationError) -> JSONResponse:
        first = exc.errors()[0] if exc.errors() else {}
        field = ".".join(str(p) for p in first.get("loc", [])[1:])
        message = f"{field}: {first.get('msg', 'Invalid input')}" if field else first.get("msg", "Invalid input")
        return JSONResponse({"error": "invalid", "message": message}, status_code=422)

    @app.get("/health")
    def health() -> dict:
        return {"ok": True}

    return app


app = create_app()
