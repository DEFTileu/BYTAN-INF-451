# Architecture decision records

One file per decision that would otherwise be re-argued every sprint. Format is deliberately
small: context, decision, alternatives, consequences.

Write a new ADR when a choice is hard to reverse, affects more than one area, or when someone on
the team will ask "why is it like this?" at the defence. Do not write one for a routine
implementation detail.

Naming: `NNNN-short-kebab-title.md`, numbered in order. An ADR is never edited after it is
accepted — supersede it with a new one and link both ways.

| # | Decision | Status |
|---|---|---|
| [0001](0001-monorepo.md) | One monorepo for frontend and backend | Accepted |
| [0002](0002-persistence-postgresql-sqlalchemy-alembic.md) | PostgreSQL + SQLAlchemy 2.x + Alembic | Accepted |
| [0003](0003-openapi-generated-typescript-client.md) | OpenAPI-generated TypeScript client | Accepted |
| [0004](0004-transparent-weighted-recommendation-scoring.md) | Transparent weighted scoring, not a learned model | Accepted |
| [0005](0005-llm-as-interface-not-authority.md) | The LLM is an interface, deterministic services decide | Accepted |
| [0006](0006-python-version-floor.md) | Python 3.9 floor, CI on 3.9 and 3.12 | Accepted |
