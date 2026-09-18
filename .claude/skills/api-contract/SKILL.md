---
name: api-contract
description: How the BYTAN backend and frontend stay in sync through the generated OpenAPI client. Use when changing or consuming an HTTP endpoint.
---

# API contract — BYTAN

Full reference: `docs/api-contract.md`. This is the working checklist.

```text
backend/app/schemas + backend/app/api/routes
   →  FastAPI OpenAPI  →  backend/openapi.json  →  @hey-api/openapi-ts
   →  frontend/src/api/generated/  →  React
```

## Five rules

1. **Contract changes start in the backend.** Never add a field to the frontend and wait.
2. **`frontend/src/api/generated/` is output.** Never hand-edit it. If it is wrong, the Pydantic
   schema is wrong.
3. **Regenerate in the same PR** and commit the result. `main` must never hold a client that
   disagrees with the schema.
4. **CI enforces it** — it regenerates and fails if the tree is dirty afterwards.
5. **Breaking changes are stated in the PR**, under "API / Data Contract".

## Regenerating

```bash
make api          # export the schema, then regenerate the client
```

or separately:

```bash
cd backend  && python -m app.scripts.export_openapi   # → backend/openapi.json
cd frontend && npm run api:generate                   # → src/api/generated/
```

The generator reads the committed `backend/openapi.json`, so the server need not be running.

## What counts as breaking

Removing or renaming a field · narrowing a type · making an optional field required · changing a
status code · changing a path or `operation_id` · changing the meaning of a value without changing
its name (the worst one — nothing catches it but a human).

Additive changes (a new optional field, a new endpoint) are not breaking.

## Checklist for a backend change

- [ ] schema in `app/schemas/`, not an inline dict
- [ ] explicit `operation_id`, snake_case verb-noun
- [ ] correct status code; errors use the shared envelope
- [ ] a domain "no" returns `200` with reasons, not an HTTP error
- [ ] `make api` run, generated client committed
- [ ] breaking? called out in the PR

## Checklist for a frontend change

- [ ] types imported from `src/api/generated/`
- [ ] no local re-declaration of a server DTO
- [ ] no field used that the schema does not have
- [ ] the generated directory is untouched in the diff

## When the backend is not ready

Land the Pydantic schema plus a route returning fixture data first, in its own small PR. Then both
sides work against a real generated client. Do not unblock the frontend by hand-writing types —
that is the drift this whole setup exists to prevent.
