# ADR-0002 — PostgreSQL + SQLAlchemy 2.x + Alembic

- **Status:** Accepted
- **Date:** 2026-09-18
- **Issue:** BYTAN-47

## Context

The repository had no persistence layer when this decision was made. BYTAN stores a course
catalog, sections, time slots, transcripts and a prerequisite graph, and the eligibility and
timetable features query them together. The data model will change several times before the final
demo.

## Decision

PostgreSQL as the database, SQLAlchemy 2.x (typed ORM, `Mapped[...]` style) as the mapper, Alembic
for migrations. PostgreSQL runs locally in Docker Compose. Tests use SQLite where the schema
allows, and the JSON fixtures otherwise.

## Alternatives considered

- **JSON fixtures only, no database.** Enough for the algorithms, not enough for the registration
  cart, user accounts and advisor review stories, which need writes and concurrent state.
- **SQLite in production.** Simpler, but the team will demo from more than one machine and the
  course expects a real data layer.
- **MongoDB.** The data is relational — courses to sections to time slots, prerequisites as edges.
  A document store would push joins into application code.

## Consequences

- A `docker compose up -d db` step is part of local setup; a contributor without Docker can still
  run the domain tests, which need no database.
- Every model change needs a migration in the same PR — enforced by the PR checklist.
- Domain logic must not import SQLAlchemy: engines take plain dataclasses, so they stay testable
  without a database.
