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

Both are idempotent and report skipped sections or transcript rows. Invalid prerequisite graphs
abort the catalog import before replacement; SQL write failures roll back the replacement.

`import_transcript` also takes `--account <email>`, which writes the transcript under that
account's own linked student record, creating and linking one if it has none (BYTAN-55). Without
it the import keeps its previous behaviour. The address is a lookup key only: it is never stored
on the student row and never printed, not even inside a database error.

`prerequisites.json` contains at most one rule per course, with `requires` and `corequires`
lists. Each directed edge is stored with its kind in `prerequisite_edges`. The fixture read path
and catalog import apply the same validation: source and target courses must exist, duplicate
rules or edges are rejected, and `requires` cycles (including self-loops) are rejected with the
cycle path. Reciprocal co-requisites are supported because courses may be selected together.
Eligibility checks direct requirements; the graph is never expanded into transitive rules.
