# API contract

The contract between `backend/` and `frontend/` is **the OpenAPI document that FastAPI generates
from the Pydantic schemas and route signatures**. Nothing else is the contract — not a wiki page,
not a hand-written `types.ts`, not a Postman collection.

```text
backend/app/schemas/*.py + backend/app/api/routes/*.py
        │  FastAPI
        ▼
   /openapi.json            (also written to backend/openapi.json for CI)
        │  @hey-api/openapi-ts
        ▼
frontend/src/api/generated/ (committed, never hand-edited)
        │
        ▼
   React application
```

## Rules

1. **A contract change starts in the backend.** Edit the Pydantic schema or the route signature.
   Never add a field to the frontend types and "wait for the backend to catch up".
2. **Generated files are never hand-edited.** Everything under `frontend/src/api/generated/` is
   output. If it is wrong, the schema is wrong.
3. **Regenerate in the same PR** as the backend change, and commit the result. `main` must never
   contain a client that disagrees with the schema.
4. **CI enforces this.** The backend workflow exports the schema; the frontend workflow regenerates
   the client and fails if the working tree is dirty afterwards.
5. **Breaking changes are called out in the PR description**, under "API / Data Contract". A change
   is breaking if an existing client call stops compiling or stops returning what it returned:
   removing or renaming a field, narrowing a type, making an optional field required, changing a
   status code, changing a path.
6. **The frontend imports types from the generated module only.** No local re-declaration of a
   server DTO. Local view models are fine; they must be built *from* generated types.

## Commands

```bash
# 1. export the schema from the backend (writes backend/openapi.json)
cd backend && python -m app.scripts.export_openapi

# 2. regenerate the typed client
cd frontend && npm run api:generate

# both at once, from the repo root
make api
```

`npm run api:generate` reads `backend/openapi.json`, so the backend does not have to be running.

## Conventions

### Paths and versioning

All application endpoints live under `/api/v1/`. `/health` and `/openapi.json` sit outside it.
Paths are plural nouns, kebab-case: `/api/v1/courses`, `/api/v1/timetable/build`.

`v1` changes in place while the project is pre-demo; a `v2` prefix would only appear if we ever
had to keep an old client working, which for a course project we do not.

### Operation ids

FastAPI derives the generated function name from the route's `operation_id`. Set it explicitly on
every route — the default is derived from the function name plus the path and produces names like
`list_courses_api_v1_courses_get`. Use snake_case verb-noun: `list_courses`, `get_course`,
`check_eligibility`, `build_timetable`.

### Status codes

| Code | When |
|---|---|
| `200` | successful read |
| `201` | resource created |
| `204` | successful delete, no body |
| `400` | the request is malformed in a way Pydantic did not catch |
| `401` / `403` | not authenticated / not allowed |
| `404` | the resource does not exist |
| `409` | the request conflicts with current state (e.g. section is full) |
| `422` | Pydantic validation failure — FastAPI emits this, do not hand-roll it |
| `500` | our bug |

### Errors

Every non-2xx response the application raises deliberately uses one envelope, declared as a
Pydantic model so it appears in the schema:

```json
{
  "error": {
    "code": "section_full",
    "message": "Section INF251-02P has no free seats.",
    "details": { "section_id": "INF251-02P" }
  }
}
```

`code` is a stable snake_case identifier the frontend may branch on. `message` is
human-readable English and may change. `details` is optional and structured.

Never return a domain refusal as a 200 with `{"ok": false}` — and never return a *domain result*
as an error. "This course is locked because you have not passed INF 251" is a successful
eligibility check with a negative verdict: `200` with a reason list. `409` is for the request being
impossible, not for the answer being no.

### Naming

Schema fields are snake_case, matching Python. The generator preserves them, so the frontend also
reads `free_seats`, not `freeSeats`. Do not add a case-conversion layer — it breaks the
one-name-per-field guarantee that makes the generated client worth having.

### Pagination

List endpoints that can exceed ~200 rows take `limit` (default 50, max 200) and `offset`, and
return `{"items": [...], "total": n, "limit": n, "offset": n}`.

## Files

| Path | What |
|---|---|
| `backend/app/schemas/` | Pydantic request/response models — the contract's types |
| `backend/app/api/routes/` | route signatures — the contract's operations |
| `backend/app/scripts/export_openapi.py` | writes `backend/openapi.json` |
| `backend/openapi.json` | committed schema snapshot, the generator's input |
| `frontend/openapi-ts.config.ts` | generator configuration |
| `frontend/src/api/generated/` | generated output — do not edit |
| `frontend/src/api/client.ts` | the one hand-written file: base URL, auth header, error unwrapping |

## When the contract is not ready yet

Frontend work does not have to wait for the backend implementation — it has to wait for the
*schema*. Land the Pydantic models and a route that returns fixture data first (one small PR), then
both sides can proceed against a real generated client.
