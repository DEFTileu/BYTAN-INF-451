# CLAUDE.md — BYTAN

Working rules for any AI agent in this repository. Read this file first, then
[AGENTS.md](AGENTS.md) for who does what (human roles and project subagents).

## 1. Identity

- **Product / project / Jira project / Jira key:** `BYTAN`.
- **Official course title (keep on cover pages and hand-ins):** *Intelligent Course Registration
  Assistant* — INF 451 course project, topic #2, team BYTAN.
- `CourseMate` is **retired** naming. Do not reintroduce it. It may still appear in archived raw
  course material and in historical Git/Jira history — leave those alone.

**What BYTAN does:** helps an SDU student through course registration — normalizes the student's
own registration data, decides eligibility and explains why a course is locked, detects timetable
conflicts, builds conflict-free timetables, ranks recommendations, and exposes all of it through a
web UI and a conversational assistant. The student always makes the final decision.

**BYTAN never submits a registration to the live SDU portal.**

## 2. Course context

- **Course:** INF 451 — Project Management Information System, SDU, Fall 2026.
- **Our sections:** lecture **04-N**, practice **15-P**.
- **Team:** 5 students — see [AGENTS.md](AGENTS.md).
- **Method:** Scrum. 7 sprint deliverables (25 %) + final project (20 %) + final
  presentation/exam (40 %) + seminar activity (15 %).

### External resources

| What | Link |
|---|---|
| **Jira (BYTAN)** — execution tracker | https://bytan.atlassian.net/browse/BYTAN |
| **GitHub** — code | https://github.com/DEFTileu/BYTAN-INF-451 |
| Our user-story sheet (BYTAN) — course backlog | https://docs.google.com/spreadsheets/d/1ESr--O2f3eqb9-60THlUHsBDp0n42Z8FidnnsC8jBNQ/edit?gid=0#gid=0 |
| Grading sheet | https://docs.google.com/spreadsheets/d/1ugaDfqwvUCnsWtuKB8OvkZLSd0gDhKaOfEVJVzf2Mvc/edit?gid=884893187#gid=884893187 |
| Course materials (Drive) | https://drive.google.com/drive/folders/16K14MloBo7lErvVuj0ao7IM2xSVVcOf_ |
| User story template | https://docs.google.com/spreadsheets/d/1Be7j8iUMkOoLqofL102YvYBFXpK7zNkh/edit?usp=sharing&ouid=107431048622011300376&rtpof=true&sd=true |

## 3. Source-of-truth map

Never invent the state of any of these. Read the live source before you write to it.

| Owns | Source of truth |
|---|---|
| Issue status, assignee, blockers, execution progress | **Jira** (`BYTAN`) |
| Code, branches, commits, PRs, reviews, CI, merge history | **GitHub** |
| Course product backlog (graded user-story template) | **Google Sheets** user-story sheet; `docs/backlog.md` is a snapshot |
| Course facts (deadlines, grading, templates) | `docs/syllabus.md`, `docs/lectures/*.md` |
| Architecture, technical decisions, API/design conventions, agent rules | this repository's Markdown |

**Jira is the only board.** Trello was dropped by team decision on 2026-09-18; do not re-introduce
it, and do not mirror issues anywhere. The Google user-story sheet stays — it is the graded course
artifact with the lecturer's 14-column template, and Jira does not replace it. Keep the two in
sync: a story on the board exists in the sheet, and vice versa.

There is no `jira-status.md` mirror in this repo — live Jira is authoritative. If Jira state is
needed and Atlassian MCP is unavailable, report that limitation rather than guessing board state.

**Direct user requests may proceed without Jira.** Do not block implementation solely because the
Atlassian MCP is absent. If the user gives no Jira key or asks to work without Jira, implement and
review from the request and codebase. Do not create, transition or comment on Jira or claim board
state. Use a `codex/<short-title>` branch, plain imperative commits and a PR that names the user
request as its acceptance criteria. Independent code review, checks and the PR still apply. Jira-linked tasks and requests to manage the board follow the Jira workflow.

## 4. Hard invariants

1. **No direct change to `main`.** Every change — code, config, docs, CI, fixtures — goes through
   a branch and a pull request. Never push to `main`, never force-push `main`. An agent may squash
   merge its own PR once the checks pass and the independent review has no open Blocker or Required
   finding. **A merge to `main` is a production deploy** — see §5.
2. **One Jira issue → one branch → one PR** for Jira-backed work. A direct no-Jira task still uses
   one branch and one PR.
   Before creating any PR, including Draft, run an independent `bytan-code-reviewer` pass using
   `.claude/skills/code-review/SKILL.md` and resolve its Blocker and Required findings.
3. **Deterministic services decide; the LLM explains.** Eligibility, prerequisites,
   timetable conflicts, timetable construction and recommendation scoring live in
   `server/bytan/domain/` and are testable without a model call. Never move a domain rule into a
   prompt.
4. **One contract, two mirrors.** `server/bytan/schemas.py` and `server/README.md` define the HTTP
   and SSE contract; `frontend/src/api/types.ts` mirrors it field for field. Change both together.
5. **Only the SDU adapter knows what SDU responses look like.** Everything else reads normalized
   internal models or fixtures.
6. **BYTAN never auto-registers a student in the live SDU portal.**
7. **Nothing is sent outward** — email, a Jira transition on someone else's issue, a Google form —
   without a human saying go.

## 5. Technology baseline

| Layer | Choice |
|---|---|
| Frontend | React 19 + TypeScript, Vite, React Router, TanStack Query, Tailwind CSS, shadcn/ui-style components, Lucide icons |
| Backend | `server/`: Python + FastAPI + Pydantic v2, SQLAlchemy 2.x, Alembic (`server/migrations`), pytest |
| Database | PostgreSQL through `BYTAN_DB_URL` (never `DATABASE_URL`, which points at an old production database): local container `bytan-v2-db` for development and tests, the `bytan` database on a shared AWS RDS in production |
| API contract | `server/bytan/schemas.py` ↔ `frontend/src/api/types.ts` (hand-mirrored) |
| Production | Vercel serves `frontend/` and proxies `/api/*` to Railway, which runs `server/` from `Dockerfile.api` |

`backend/` is the old implementation, kept only as a reference until nobody needs it. Do not change
it.

No Redux. No vector database unless a real retrieval need is demonstrated
(see `.claude/skills/ai-ml-engineering/rag.md`).

Setup and commands: [README.md](README.md) and [HANDOFF.md](HANDOFF.md) §3.

### Production and merging

- Site `bytan.javazhan.tech` is Vercel (project `bytan-inf-451`); the API `api-bytan.javazhan.tech`
  is Railway (project `bytan`, environment `production`, service `api`). Details, variables and the
  WebSocket ticket flow: [docs/railway-deployment.md](docs/railway-deployment.md).
- **Both deploy on every push to `main`.** Merging a PR deploys it. Railway runs
  `alembic upgrade head` before promoting the new API, so a migration must be safe to run against
  the live database.
- GitHub Actions are off on purpose. Before merging, run the server and frontend checks from
  [HANDOFF.md](HANDOFF.md) §3 yourself and put the summary lines in the PR body.
- After a merge, check `/health` and one affected authenticated endpoint, not `/health` alone.
- The production database is shared with other projects: touch only the `bytan` database, and never
  print `DATABASE_URL`, tokens or other secrets.

## 6. How a task starts

A developer hands over a task; the agent runs it end to end. Jira-linked tasks leave Jira current;
direct no-Jira requests follow the path above.

```text
/task BYTAN-21              …or…  /task "why does the timetable ignore my free Friday?"
```

`/task` is the orchestrator (`.claude/commands/task.md`): it checks Definition of Ready, branches,
routes to the right subagent, verifies, runs the independent review, opens the PR and merges it once
the checks pass and the review is clean. For Jira-linked tasks it also resolves and transitions the
issue. It requests `@DEFTileu` as reviewer when he is
not the PR author.

`/done BYTAN-21` is the other half — it verifies the PR is actually merged and the Definition of
Done is met, then moves the issue to `Готово`. Nothing marks itself done.

Both are thin: the rules live in the skills below, and the orchestrator only sequences them.

## 7. Skills — read the one that matches your task

Detailed rules live in `.claude/skills/`, not here. Do not duplicate them into this file.

| Skill | When |
|---|---|
| `jira-lifecycle` | any Jira read/write |
| `git-pr-workflow` | branching, commits, PRs |
| `react-frontend` | anything under `frontend/` |
| `fastapi-backend` | anything under `backend/` except `app/ai/` |
| `api-contract` | changing or consuming the HTTP contract |
| `ai-ml-engineering` | anything under `server/bytan/assistant/` |
| `design-system` | UI/UX decisions, new screens |
| `code-review` | independent review before creating any PR (including Draft), and after relevant changes before handover |
| `qa-gate` | before marking anything ready for review or done |

## 8. The lecture rule

**Never read `.pdf` or `.pptx` from `docs/` during normal work.** They are heavy, they burn
context, and they are already processed.

- Need course content → read `docs/lectures/*.md` and `docs/syllabus.md`.
- A new lecture arrives → put the original in `docs/raw_lectures/`, run
  `python3 scripts/extract_material.py "<file>"`, write the processed `.md` into
  `docs/lectures/`, update `docs/lectures/README.md`. Full procedure is in that README.
- If a fact is missing from the processed file, fix the processed file — do not work around it by
  re-reading the binary every time.
- Processed files must stay faithful: keep definitions, template columns, deadlines, grading rules
  and links verbatim; never invent content; mark image-only slides as such.

## 9. Spreadsheets (course backlog, grading sheet)

- **Local file (preferred for editing):** `File > Download > Microsoft Excel (.xlsx)` into `docs/`,
  edit it with openpyxl/pandas, re-upload manually.
- **Read-only via the browser:** the sheet is private, so `curl` gets HTTP 401. Use the
  Claude-in-Chrome tools with the owner's logged-in session. Do **not** type into the live sheet
  without an explicit instruction — it is shared and edits are immediate.

`docs/backlog.md` is the Markdown snapshot; re-sync it (and its "Last synced" date) when the sheet
changes. The sheet stays the source of truth. Column format and the HC/LC legend are in
`docs/backlog.md`.

## 10. Deliverable rules

- Every sprint deliverable lives in `weeks/sprint-XX/` as Markdown (plus exported PDF/XLSX if the
  instructor asks).
- Scope is written top-down: **Project goal → EPIC → User Story → Feature** (week 01).
- Estimations use the template's `x / range` form and one of HC&HV / LC&HV / HC&LV / LC&LV.
- Deliverables are written in **English**. Team chat may be in Russian/Kazakh; artifacts are not.
- Cross-check `docs/syllabus.md` and the grading sheet before promising a date. Never fabricate a
  deadline.

## 11. Security and privacy

Never commit: SDU passwords, session cookies, access tokens, auth headers, raw identifying
transcript data, private student IDs, or any secret.

- Secrets go in `.env` (git-ignored); `.env.example` documents the keys with no values.
- The project runs on real SDU registration data from **our own accounts only**, anonymized before
  it enters Git.
- A synthetic fixture in `fixtures/synthetic/` must always keep the demo runnable with no live
  portal access.
- LLM prompts, logs and traces must not carry identifying student data.
- Full rules: [docs/project-brief.md](docs/project-brief.md).

## 12. Working rules for agents

- Do the task that was asked. Implement the issue, make only the supporting changes it needs, and
  do not "improve everything while here". A large unrelated refactor becomes its own Jira issue.
- Comment only where the "why" is invisible in the code — a workaround, a non-obvious constraint, a
  decision that looks wrong until it is explained; a Tailwind arbitrary value like `w-[437px]` is
  exactly that case. Rationale for a design choice belongs in the PR body and the issue's PR-ready
  comment, not in a module header. Existing comments are not a cleanup target.
- When you are asked to justify your choices, the justification goes in your report and the PR
  body, never into the source.
- If a course requirement conflicts with the request, say so in one or two sentences and continue.
- Cite a course claim as `docs/lectures/week-01-practice-01.md:LINE`. If it is not in a processed
  file or the syllabus, it is not a course fact.
- Academic integrity: we must be able to defend every deliverable in front of the instructor. No
  filler nobody on the team can explain.
- Instructor communication goes through university Gmail only. Agents draft such email; they never
  send it.
- If implementing would require guessing a product decision, expose the ambiguity instead of
  inventing it.
