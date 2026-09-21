# ADR-0001 — One monorepo for frontend and backend

- **Status:** Accepted
- **Date:** 2026-09-18
- **Issue:** BYTAN-47

## Context

BYTAN is a React frontend and a FastAPI backend built by five students in one semester, with an
API contract that will change every sprint. The team has no release process, no package registry
and no infrastructure for cross-repository versioning.

## Decision

Keep frontend and backend in one repository, `DEFTileu/BYTAN-INF-451`, with top-level `frontend/`
and `backend/` directories. CI is path-aware so a frontend change does not run backend jobs.

## Alternatives considered

- **Two repositories.** Realistic for a product with separate deploy cadences, but here it means a
  contract change needs two PRs in two repos that can merge out of order, and a sprint
  demo that can be broken by a half-merged pair.
- **Three repositories (frontend, backend, shared contract package).** Same problem, plus a
  publishing step the team does not have.

## Consequences

- One PR can change the backend schema and the regenerated client together, so `main` is never
  internally inconsistent.
- CI must filter by path, otherwise every PR runs every job.
- `CODEOWNERS` carries the ownership split that separate repositories would have given for free.
- If the project ever needs independent deploys, splitting later is a mechanical `git filter-repo`
  job — cheaper than paying the two-repo cost for the whole semester.
