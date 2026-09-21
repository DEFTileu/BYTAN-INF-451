# ADR-0003 — OpenAPI-generated TypeScript client

- **Status:** Accepted
- **Date:** 2026-09-18
- **Issue:** BYTAN-47

## Context

Five people work on both sides of one HTTP contract. Hand-written frontend types drift from the
backend schema silently: the type compiles, the request fails at runtime, and nobody notices until
the demo.

## Decision

FastAPI's generated OpenAPI document is the contract. `@hey-api/openapi-ts` generates TypeScript
types and a typed client into `frontend/src/api/generated/`, which is committed and never
hand-edited. CI regenerates and fails if the committed output differs from the schema.

## Alternatives considered

- **Hand-written types in `frontend/src/types/`.** Zero tooling, but nothing detects drift.
- **`openapi-typescript` (types only, no client).** Lighter, but every call site then hand-writes
  fetch plumbing and URL strings — the exact place path and method typos live.
- **tRPC or a shared schema package.** Both assume TypeScript on the server.

## Consequences

- A backend contract change is a two-file PR: the schema/route, and the regenerated client.
- The generated directory is noisy in diffs. It is marked `linguist-generated` in `.gitattributes`
  so GitHub collapses it in reviews.
- Frontend work is blocked on the backend schema existing — which is the correct order, and it is
  why the schema can be stubbed before the implementation lands.
