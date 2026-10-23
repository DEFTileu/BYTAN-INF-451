# BYTAN backend

FastAPI + Pydantic v2 + SQLAlchemy 2.x. Conventions:
[`.claude/skills/fastapi-backend/SKILL.md`](../.claude/skills/fastapi-backend/SKILL.md).

```bash
uv sync --locked --extra dev        # installs exactly what backend/uv.lock pins into .venv
.venv/bin/uvicorn app.main:app --reload --port 8000     # http://localhost:8000/docs
.venv/bin/pytest
```

From the repository root, `make setup-backend`, `make backend`, `make backend-check` do the same.

## Dependencies

`pyproject.toml` states the supported ranges; `uv.lock` pins the exact versions CI tests and the
production image (`Dockerfile.api`) installs. The lock is universal, so one file covers the
Python 3.9 floor and 3.12 ([ADR-0006](../docs/adr/0006-python-version-floor.md)). CI and the image
run `uv sync --locked`, which fails if `pyproject.toml` and the lock disagree.

To change a dependency, edit `pyproject.toml`, run `make lock` (or `uv lock`), and commit both
files. To take newer releases, run `uv lock --upgrade` (or `--upgrade-package <name>`), then run
`make backend-check` and `make api` and commit the result. Install uv from
<https://docs.astral.sh/uv/>; the version CI uses is `UV_VERSION` in
`.github/workflows/backend-ci.yml`, and `Dockerfile.api` uses the same one.

## What the SQLite suite does not cover

The default suite runs on SQLite (in memory or a temp file) so it is fast and needs no services.
It cannot show how PostgreSQL behaves: migrations are applied by `alembic upgrade head` on SQLite
only, constraint and partial-index semantics are SQLite's, and the concurrent turn-admission tests
in `tests/repositories/test_assistant_conversations.py` run against SQLite unless told otherwise.

Setting `BYTAN_TEST_POSTGRES_URL` (for example `make db`, then `make test-postgres`) enables:

- `tests/postgres/` - migrations apply and roll back, the migrated schema matches the models, the
  one-active-chat-per-plan partial index, unique turn request and sequence, and cascade deletes;
- the PostgreSQL parameter of the concurrent turn-admission tests.

Each run works in its own schema and drops it afterwards. CI runs the same in the `postgres` job of
`.github/workflows/backend-ci.yml` against `postgres:16-alpine`, the production major version.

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
