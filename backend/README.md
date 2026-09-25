# BYTAN backend

FastAPI + Pydantic v2 + SQLAlchemy 2.x. Conventions:
[`.claude/skills/fastapi-backend/SKILL.md`](../.claude/skills/fastapi-backend/SKILL.md).

```bash
python3 -m venv .venv && .venv/bin/pip install -e ".[dev]"
.venv/bin/uvicorn app.main:app --reload --port 8000     # http://localhost:8000/docs
.venv/bin/pytest
```

From the repository root, `make setup-backend`, `make backend`, `make backend-check` do the same.

## Layout

```text
app/
  api/routes/      HTTP only — parse, call one service, map the result
  services/        orchestration and use cases
  domain/          deterministic engines: eligibility, timetable, recommendations
                   pure functions over dataclasses — no I/O, no framework, no clock
  repositories/    persistence, fixture loading, and the SDU adapter
  models/          SQLAlchemy models
  schemas/         Pydantic request/response models — the API contract
  ai/              LLM orchestration, tools, prompts, evals
  core/            settings, errors
  scripts/         export_openapi.py
tests/             mirrors the package layout
```

The dependency direction is `api → services → domain → repositories`, and `domain` imports nothing
from the others. `tests/domain/test_domain_purity.py` enforces that mechanically.

## Data

Everything runs from `fixtures/synthetic/` by default (`BYTAN_DATA_SOURCE=fixture`) so the demo
works with no live SDU access and no database. PostgreSQL is only needed for the stories that
write — accounts, the registration cart, advisor review.

To put the same data in the SQL tables for those stories, import it — catalog first, because a
transcript row is only stored if its course code is in the catalog:

```bash
python -m app.scripts.import_catalog      # courses, sections, time slots, prerequisite edges
python -m app.scripts.import_transcript   # student profiles and transcripts
```

Both are idempotent, and both report what they skipped rather than failing on one bad row.
