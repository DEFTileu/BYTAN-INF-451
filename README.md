# BYTAN

**Intelligent Course Registration Assistant** — INF 451 course project, topic #2, team BYTAN
(SDU, Fall 2026).

BYTAN helps an SDU student through the registration period. It reads the student's study plan,
transcript and the semester's catalog, then:

- decides whether a course can be taken, and **explains every refusal** by naming the missing
  prerequisite;
- detects timetable conflicts between sections;
- searches lecture (`N`) and practice (`P`) combinations for **conflict-free timetables**, ranked
  by the student's preferences, and names the blocking pair when none exists;
- ranks course recommendations, each carrying the signals that produced its rank;
- exposes all of it through a web UI and a conversational assistant.

Two invariants the whole design follows from:

```text
The LLM understands and explains. Deterministic BYTAN services decide.
BYTAN never submits a registration to the live SDU portal.
```

## Repository

One monorepo ([ADR-0001](docs/adr/0001-monorepo.md)).

```text
frontend/            React 19 + TypeScript + Vite + Tailwind
  src/api/generated/   generated from the backend's OpenAPI schema — never hand-edited
backend/             FastAPI + Pydantic v2 + SQLAlchemy 2 + Alembic
  app/api/             HTTP only
  app/services/        application layer
  app/domain/          deterministic engines: eligibility · timetable · recommendations
  app/repositories/    persistence, fixtures, the SDU adapter
  app/ai/              LLM orchestration, tools, prompts, evals
fixtures/synthetic/  the offline dataset the demo runs on
docs/                architecture, API contract, design system, ADRs, course material
weeks/               sprint deliverables
.claude/             project subagents, skills, guard hooks
.github/             CI, PR template, CODEOWNERS
```

## Setup

Prerequisites: **Python ≥ 3.9**, **Node ≥ 20**, and Docker only if you need the database.

```bash
git clone https://github.com/DEFTileu/BYTAN-INF-451.git
cd BYTAN-INF-451
cp .env.example .env      # fill in as needed; .env is git-ignored and stays that way
make setup                # backend venv + frontend node_modules
```

Everything reads `fixtures/synthetic/` by default, so a fresh clone runs with **no database and no
SDU credentials**.

## Running

```bash
make backend     # API   → http://localhost:8000   (docs at /docs)
make frontend    # web   → http://localhost:5173
```

Two terminals, or run them in the background. The Vite dev server proxies `/api` to the backend, so
there is one origin in development.

To run the local UI against the **deployed** API instead of a local backend, copy
`frontend/.env.example` to `frontend/.env` and set
`BYTAN_API_PROXY_TARGET=https://api-bytan.javazhan.tech`, then `make frontend`. Everything you do
while signed in then writes to the production database. SDU Platform sign-in still returns to the
production site, because its redirect URI is fixed.

### Database

Only needed for the stories that write — accounts, the registration cart, advisor review.

```bash
make db          # docker compose up -d db   (PostgreSQL 16 on :5432)
make migrate     # alembic upgrade head
make db-down     # stop it; add -v yourself to drop the volume
```

## Tests and checks

These are exactly what CI runs. Run them before marking a PR ready.

```bash
make check            # everything below
make backend-check    # ruff check · ruff format --check · pytest
make frontend-check   # lint · typecheck · test · build
make evals            # AI eval suite, no live model call
```

## Registration tools without a model

The deterministic preparation API exposes the current student context, data gaps and validated
algorithm calls at `/api/v1/registration/context` and `/api/v1/registration/tools`.
See [registration foundation](docs/registration-foundation.md) for examples, live-data limitations
and compatibility changes.

## The API contract

FastAPI's OpenAPI schema is the contract between backend and frontend. The TypeScript client is
generated from it and committed; CI fails if the two disagree.

```bash
make api    # export backend/openapi.json, then regenerate frontend/src/api/generated/
```

Never hand-edit `frontend/src/api/generated/`. A contract change starts in `backend/app/schemas/`.
Rules: [docs/api-contract.md](docs/api-contract.md), [ADR-0003](docs/adr/0003-openapi-generated-typescript-client.md).

## How we work

| Owns | Source of truth |
|---|---|
| Issue status, assignee, blockers — **the** board | **Jira** — [`BYTAN`](https://bytan.atlassian.net/browse/BYTAN) |
| Code, branches, PRs, CI | **GitHub** — this repository |
| The graded course backlog | the user-story Google Sheet; snapshot in [docs/backlog.md](docs/backlog.md) |
| Architecture and conventions | this repository's Markdown |

### Picking up a task

```text
/task BYTAN-21          # or: /task "what a developer asked for"
```

The agent resolves the issue, checks Definition of Ready, moves it to `В работе`, branches, routes
the work to the right subagent, runs the same checks CI runs, opens the PR with `@DEFTileu` as
reviewer, and stops. After a human merges, `/done BYTAN-21` verifies the Definition of Done and
moves the issue to `Готово`.

Both need the **Atlassian MCP connector**; without it every agent is required to stop rather than
guess board state.

Code review is Tileuzhan Sairanbek (`@DEFTileu`). `bytan-code-reviewer` runs before him, not
instead of him.

### Contributing — the one hard rule

```text
NO DIRECT CHANGE TO MAIN
```

Every change goes through a branch and a pull request, and **a human merges**.

```text
1 Jira issue  →  1 branch  →  1 PR

branch   story/BYTAN-16-sdu-data-adapter
commit   BYTAN-16 feat: add SDU adapter
PR       [BYTAN-16] Add SDU data adapter
```

Full workflow: [`.claude/skills/git-pr-workflow/SKILL.md`](.claude/skills/git-pr-workflow/SKILL.md)
and [`.claude/skills/jira-lifecycle/SKILL.md`](.claude/skills/jira-lifecycle/SKILL.md).
Branch protection settings: [docs/github-branch-protection.md](docs/github-branch-protection.md).

## Privacy

The project uses real SDU registration data from **our own accounts only**, anonymized before it
enters Git. Never commit a portal password, cookie, session token, real student ID or
un-anonymized transcript. `fixtures/synthetic/` keeps the demo runnable with no live access — and
it is entirely invented. Full rules: [CLAUDE.md](CLAUDE.md) §11 and
[docs/project-brief.md](docs/project-brief.md).

## Documentation

| Document | What |
|---|---|
| [CLAUDE.md](CLAUDE.md) | rules for any AI agent working here — read first |
| [AGENTS.md](AGENTS.md) | team roster, Scrum roles, the five project subagents |
| [docs/project-brief.md](docs/project-brief.md) | goal, success criteria, EPICs, product boundaries |
| [docs/architecture.md](docs/architecture.md) | how the system is put together, and why |
| [docs/api-contract.md](docs/api-contract.md) | the backend↔frontend contract |
| [docs/design-system.md](docs/design-system.md) | tokens, UI states, accessibility floor |
| [docs/adr/](docs/adr/) | decisions, with the alternatives we rejected |
| [docs/syllabus.md](docs/syllabus.md), [docs/lectures/](docs/lectures/) | processed course material |


деплой
