# ADR-0006 — Python 3.9 floor, CI on 3.9 and 3.12

- **Status:** Accepted
- **Date:** 2026-09-18
- **Issue:** BYTAN-47

## Context

At least one team machine has only the macOS system Python (3.9.6), with no pyenv and no
alternative interpreter. FastAPI, Pydantic v2 and SQLAlchemy 2.x all still support 3.9, and were
verified to install and run on it.

## Decision

`requires-python = ">=3.9"`. Backend code uses `from __future__ import annotations` so modern
annotation syntax is available everywhere. CI runs the backend job on **both** 3.9 and 3.12 so
divergence is caught rather than discovered on someone's laptop.

## Alternatives considered

- **`>=3.11` only.** Cleaner language features, but it locks a team member out of running the
  backend at all, which in a 7-sprint course is a real cost.
- **`>=3.9` with CI only on 3.12.** Hides exactly the incompatibility the floor is meant to allow.

## Consequences

- No `match` statements, no PEP 604 unions evaluated at runtime, no `typing.Self`, no
  `tomllib` — use `typing.Optional`/`Union` and `tomli` if ever needed.
- The 3.9 CI job is the one that will fail first when someone uses a newer feature; that is
  intentional.
- Revisit when every team machine has 3.11+.
