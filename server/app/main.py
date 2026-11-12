# shortcut: Railway's saved start command is still `uvicorn app.main:app` from the old backend and
# railway.toml does not override it; clear it in the Railway dashboard, then delete this package.
from bytan.main import app  # noqa: F401
