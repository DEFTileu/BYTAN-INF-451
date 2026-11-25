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
  src/api/types.ts     the API types, mirrored by hand from server/bytan/schemas.py
server/              FastAPI + Pydantic v2 + SQLAlchemy 2 + Alembic (the running API)
  bytan/routes/        HTTP only
  bytan/domain/        deterministic engines: eligibility · conflicts · timetable · recommendations · plan
  bytan/assistant/     LLM orchestration, tools, prompts, keyword fallback
  bytan/sdu_*.py       the SDU adapter: sign-in, live catalog, profile, transcript
  migrations/          Alembic
backend/             the old implementation, kept as a reference only
docs/                architecture, design system, ADRs, course material, deployment
weeks/               sprint deliverables
.claude/             project subagents, skills, guard hooks
.github/             PR template, CODEOWNERS, CI workflows (Actions are off)
```

Production: Vercel serves `frontend/` at `bytan.javazhan.tech` and proxies `/api/*` to Railway, which
runs `server/`. **Both deploy on every push to `main`.** See
[docs/railway-deployment.md](docs/railway-deployment.md).

## Setup

Prerequisites: **Python ≥ 3.12**, **Node ≥ 20**, and Docker for the local PostgreSQL.

```bash
git clone https://github.com/DEFTileu/BYTAN-INF-451.git
cd BYTAN-INF-451
pip install -r server/requirements.txt    # in a 3.12+ venv
cd frontend && npm ci
```

The server runs offline: without `BYTAN_LLM_API_KEY` the assistant uses a keyword router, and email
accounts read the demo catalog in `server/bytan/data/`. No SDU credentials are needed.

## Running

Always unset `DATABASE_URL` for server commands: in this repo it can point at an old production
database, and the server refuses anything but the local container outside production.

```bash
docker start bytan-v2-db        # PostgreSQL 16 on 127.0.0.1:55440 (dbs bytan_v2, bytan_v2_test)
cd server && env -u DATABASE_URL python -m alembic upgrade head
cd server && env -u DATABASE_URL python -m uvicorn bytan.main:app --reload --port 8010
cd frontend && BYTAN_API_PROXY_TARGET=http://localhost:8010 npx vite --port 5180
```

To run the local UI against the **deployed** API instead, copy `frontend/.env.example` to
`frontend/.env` and set `BYTAN_API_PROXY_TARGET=https://api-bytan.javazhan.tech`. Everything you do
while signed in then writes to the production database. SDU Platform sign-in still returns to the
production site, because its redirect URI is fixed.

## Tests and checks

GitHub Actions are off, so run these yourself before merging and put the summary lines in the PR
body.

```bash
cd server && env -u DATABASE_URL python -m pytest -q -o addopts=""
cd frontend && npx vitest run && npx tsc -b --noEmit && npx eslint src
```

More detail, including what is live and what is not: [HANDOFF.md](HANDOFF.md).

## The API contract

`server/bytan/schemas.py` and [server/README.md](server/README.md) define the HTTP and SSE
contract. `frontend/src/api/types.ts` mirrors it field for field by hand. Change both in the same
PR.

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
the work to the right subagent, runs the checks, opens the PR with `@DEFTileu` as reviewer and
merges it once the checks pass and the independent review is clean. Merging deploys to production.
Then `/done BYTAN-21` verifies the Definition of Done and moves the issue to `Готово`.

Both need the **Atlassian MCP connector**; without it every agent is required to stop rather than
guess board state.

Code review is Tileuzhan Sairanbek (`@DEFTileu`). `bytan-code-reviewer` runs before him, not
instead of him.

### Contributing — the one hard rule

```text
NO DIRECT CHANGE TO MAIN
```

Every change goes through a branch and a pull request. Merging a PR deploys it to production.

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
