---
name: fastapi-backend
description: Conventions for BYTAN's FastAPI backend — layering, schemas, services, domain purity, repositories, migrations, errors, tests. Use for any change under backend/ outside app/ai/.
---

# FastAPI backend — BYTAN

Stack: Python (floor 3.9, see `docs/adr/0006-python-version-floor.md`), FastAPI, Pydantic v2,
SQLAlchemy 2.x, Alembic, pytest, ruff.

## Layering — the rule everything else follows from

```text
app/api/routes    →  app/services  →  app/domain  →  app/repositories
```

Dependencies point downward only.

| Layer | Owns | Must not |
|---|---|---|
| `api/routes` | parse input, call **one** service, map to a response schema, map domain errors to HTTP | contain business rules or queries |
| `services` | orchestration, transactions, use cases | contain academic rules that belong in `domain` |
| `domain` | the deterministic engines | import SQLAlchemy, FastAPI, `app/ai`, or do any I/O |
| `repositories` | persistence, the SDU adapter, fixture loading | leak SDU response shapes upward |

### Domain purity — why it matters here

`app/domain/eligibility`, `app/domain/timetable` and `app/domain/recommendations` are the graded
algorithms. They take plain dataclasses and return plain dataclasses. No database, no network, no
framework, no `datetime.now()` or `random` that is not passed in.

This is not architectural taste: it is what makes those algorithms unit-testable in milliseconds,
reproducible in a demo, and defensible in the final exam.

Every domain result carries its **reasons**, not just its verdict. `EligibilityResult` says which
prerequisite is missing; a recommendation carries the signals that produced its score. Never build
a second explanation path in a route or the UI — it will drift from the one that decided.

## Schemas

`app/schemas/` holds the API's Pydantic models — these are the contract (`api-contract`). They are
separate from SQLAlchemy models in `app/models/` and from domain dataclasses in `app/domain/`.
Three layers, three types; the mapping between them is explicit and boring, and that is correct.

- snake_case field names (the generated TS client keeps them);
- every field documented; constrained types where there is a real constraint;
- separate `…Create` / `…Read` models — never accept the same model you return;
- never expose an internal id, a raw SDU payload or anything identifying.

## Routes

```python
@router.get(
    "/courses",
    response_model=CourseListResponse,
    operation_id="list_courses",
    summary="List courses offered this semester",
)
```

Explicit `operation_id` on every route — it becomes the generated client's function name. Inject
dependencies (`Depends`) rather than constructing services inline. Keep the body to a handful of
lines.

## Errors

One envelope, declared as a Pydantic model so it reaches the schema:

```json
{"error": {"code": "section_full", "message": "…", "details": {}}}
```

Raise a domain exception in `domain`/`services`; translate it to HTTP in one exception handler, not
in each route. `code` is stable and snake_case; `message` is English and may change.

A domain "no" is not an HTTP error. "Locked, you have not passed INF 251" is `200` with a verdict
and reasons. `409` means the request itself is impossible.

## Persistence

SQLAlchemy 2.x typed style (`Mapped[...]`, `mapped_column`). Queries live in `app/repositories/`,
one repository per aggregate, returning domain dataclasses or models — never `Row` tuples leaking
upward.

**A model change without an Alembic migration in the same PR is a blocker.** Autogenerate, then
read the migration: it misses renames, server defaults and constraint changes, and it will happily
generate a destructive drop. Migrations must be reversible.

```bash
alembic revision --autogenerate -m "BYTAN-17 add section capacity"
alembic upgrade head
```

## The SDU adapter

`app/repositories/sdu/` is the only place that knows what an SDU response looks like. It outputs
normalized, anonymized models. It is read-only. It never submits a registration. Everything else in
the backend works against those models or against `fixtures/synthetic/`.

## Tests

pytest, under `backend/tests/`, mirroring the package layout.

- **Domain tests first**, and they need nothing but the function. Cover the boundaries: slots that
  touch but do not overlap, an exactly-full section, an empty candidate set, a prerequisite cycle,
  a selected co-requisite that is itself ineligible.
- **API tests** through `TestClient`: status codes, validation, the error envelope.
- **Repository tests** where the query is non-trivial.
- No test may require the live SDU portal or a model call.

```bash
ruff check . && ruff format --check . && pytest
```

Exactly what CI runs.
