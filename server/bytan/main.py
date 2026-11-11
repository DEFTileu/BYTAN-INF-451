import importlib

from fastapi import FastAPI

from bytan.db import create_all

ROUTERS = ["auth", "me", "courses", "plan", "chats", "sdu"]


def create_app() -> FastAPI:
    app = FastAPI(title="BYTAN", version="2.0.0")
    for name in ROUTERS:
        try:
            module = importlib.import_module(f"bytan.routes.{name}")
        except ModuleNotFoundError as error:
            if error.name != f"bytan.routes.{name}":
                raise
            continue
        app.include_router(module.router)

    @app.on_event("startup")
    def _startup() -> None:
        create_all()

    @app.get("/health")
    def health() -> dict:
        return {"ok": True}

    return app


app = create_app()
