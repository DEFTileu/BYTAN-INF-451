# BYTAN — the same commands CI runs. If it passes here it should pass there.
#
#   make help        list targets
#   make check       everything CI checks, in one go

BACKEND  := backend
FRONTEND := frontend
PY       := $(BACKEND)/.venv/bin/python
PIP      := $(BACKEND)/.venv/bin/pip

.DEFAULT_GOAL := help
.PHONY: help setup setup-backend setup-frontend db db-down migrate import-catalog \
        backend frontend api check backend-check frontend-check \
        lint format test evals clean

help: ## Show this help
	@grep -hE '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) \
	  | awk 'BEGIN{FS=":.*?## "}{printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2}'

# --- setup -------------------------------------------------------------------

setup: setup-backend setup-frontend ## Install both toolchains

setup-backend: ## Create backend/.venv and install the backend (editable, with dev extras)
	python3 -m venv $(BACKEND)/.venv
	$(PIP) install --upgrade pip
	$(PIP) install -e "$(BACKEND)[dev]"

setup-frontend: ## Install frontend dependencies from the lockfile
	cd $(FRONTEND) && npm ci

# --- infrastructure ----------------------------------------------------------

db: ## Start PostgreSQL in Docker
	docker compose up -d db

db-down: ## Stop PostgreSQL (keeps the volume)
	docker compose down

migrate: ## Apply Alembic migrations
	cd $(BACKEND) && .venv/bin/alembic upgrade head

import-catalog: ## Import the fixture catalog into the database
	cd $(BACKEND) && .venv/bin/python -m app.scripts.import_catalog

# --- run ---------------------------------------------------------------------

backend: ## Run the API on http://localhost:8000
	cd $(BACKEND) && .venv/bin/uvicorn app.main:app --reload --port 8000

frontend: ## Run the web app on http://localhost:5173
	cd $(FRONTEND) && npm run dev

# --- API contract ------------------------------------------------------------

api: ## Export the OpenAPI schema and regenerate the TypeScript client
	cd $(BACKEND) && .venv/bin/python -m app.scripts.export_openapi
	cd $(FRONTEND) && npm run api:generate

# --- checks ------------------------------------------------------------------

check: backend-check frontend-check ## Run every check CI runs

backend-check: ## ruff + pytest
	cd $(BACKEND) && .venv/bin/ruff check . && .venv/bin/ruff format --check . && .venv/bin/pytest

frontend-check: ## lint + typecheck + test + build
	cd $(FRONTEND) && npm run lint && npm run typecheck && npm test -- --run && npm run build

lint: ## Lint both sides
	cd $(BACKEND) && .venv/bin/ruff check .
	cd $(FRONTEND) && npm run lint

format: ## Format both sides in place
	cd $(BACKEND) && .venv/bin/ruff format .
	cd $(FRONTEND) && npm run format

test: ## Tests only
	cd $(BACKEND) && .venv/bin/pytest
	cd $(FRONTEND) && npm test -- --run

evals: ## AI eval suite (no live model call)
	cd $(BACKEND) && .venv/bin/pytest app/ai/evals -m "not live_llm"

clean: ## Remove build artefacts and caches
	rm -rf $(BACKEND)/.venv $(BACKEND)/.pytest_cache $(BACKEND)/.ruff_cache
	rm -rf $(FRONTEND)/node_modules $(FRONTEND)/dist
	find . -name __pycache__ -type d -prune -exec rm -rf {} +
