# AGENTS.md — team BYTAN, human roles and project subagents

**Continuing work on the app? Read [HANDOFF.md](HANDOFF.md) first:** what is live in production,
how it is wired, what to do next and the traps.

Vendor-neutral entry point. The working rules are in [CLAUDE.md](CLAUDE.md) — read that first;
this file covers **who is who**, **which GitHub/Jira account belongs to whom**, and **which
subagent to use for which kind of work**.

Claude subagents do not replace Scrum roles. A subagent is a way of splitting *implementation*
work; the Product Owner, Scrum Master and Development Team are people, and they own the decisions.

## 1. Team roster (INF 451, lecture 04-N / practice 15-P)

| # | Student ID | Name | Short name in the sheet | Scrum role | GitHub | Jira |
|---|---|---|---|---|---|---|
| 1 | 240103158 | Bakdaulet Omirzak | `Bakosh` | Development Team — recommendation system | `240103158` | Бақдәулет Өмірзақ |
| 2 | 240103107 | Nurdaulet Berdikul | `Nurda` | **Product Owner** — backlog, priorities, contact with lecturer | `nurberdikul` | ⬜ not invited yet (BYTAN-38) |
| 3 | 240103130 | Toleubek Yerassyl | — | **Scrum Master** — sprint ceremonies, board hygiene, deliverable assembly | ⬜ TODO(team) | Yerassyl Toleubek |
| 4 | 240103111 | Alpamys Naukan | — | Development Team — schedule conflict detection + eligibility checking | `Alpam-tech` | Naukan Alpamys |
| 5 | 240103112 | Tileuzhan Sairanbek | `Tikow` | Development Team — registration chatbot + repo owner | `DEFTileu` | Тілеужан Сайранбек |

PO and Scrum Master are agreed by the team (2026-09-10). The capability split inside the
Development Team can still move — change the table if it does.

Two rows still need filling in: Toleubek's GitHub login (he is not a collaborator on the repo yet)
and Nurdaulet's Jira account (tracked as BYTAN-38). Do not guess either — ask the person.

### Tool access checklist (each member, once)

| Tool | Why | How |
|---|---|---|
| **Jira** (`bytan.atlassian.net`) | execution tracker — status, assignee, blockers | site invite from the repo owner |
| **GitHub** (`DEFTileu/BYTAN-INF-451`) | code, PRs, CI | collaborator invite |
| **Atlassian MCP** | lets your agent read and write BYTAN issues — needed for Jira-backed `/task` work | Atlassian connector in your Claude client |

Verify the Atlassian MCP by asking the agent to read `BYTAN-1` before Jira-backed work. Without it,
agents must not guess board state. Direct no-Jira requests follow [CLAUDE.md](CLAUDE.md).

Trello is gone (team decision, 2026-09-18). One board: Jira.

## 2. What roles a Scrum project actually needs

Two different things are called "role" in this course — do not mix them up.

### (a) Scrum roles — who is who in the team (3 mandatory)

| Role | How many | Responsibility | Ours |
|---|---|---|---|
| **Product Owner** | 1 | Owns the product backlog and priorities, decides *what* is built and in which order, talks to the customer (= lecturer), accepts or rejects the sprint result. Must attend every Sprint Planning and Demo (week 01 slide). | **Nurdaulet Berdikul** |
| **Scrum Master** | 1 | Runs the ceremonies (planning, daily, review/demo, retrospective), keeps the Jira board and the story sheet clean, removes blockers, assembles the sprint hand-in. Not a boss — a facilitator. | **Toleubek Yerassyl** |
| **Development Team** | 3–9 | Self-organizing, cross-functional; estimates stories, does design + code + test, delivers a working increment each sprint. | **Bakdaulet, Alpamys, Tileuzhan** |

With 5 people the standard split is exactly this: 1 PO + 1 SM + 3 developers. Everything else
(analyst, designer, QA, DevOps, tech writer) is a **hat inside the Development Team**, not a
separate Scrum role. For our project the useful hats are:

| Hat | Why our project needs it | Ours |
|---|---|---|
| Backend / data | Course catalog, sections, timetable, transcripts — everything else depends on it | Toleubek (SM) |
| Algorithms | Recommendation engine + conflict/eligibility rules | Bakdaulet, Alpamys |
| Frontend / chatbot | Registration chatbot UI and the pages already in the backlog | Tileuzhan |
| QA | Fills the `QATest` column and actually runs the checks before the demo | rotates each sprint |
| Documentation | Sprint deliverables, final presentation | Nurdaulet (PO) + Toleubek (SM) |

Every team member must still be able to explain the whole project — the final exam is a defence.

### (b) `User_role` in the story sheet — who the story is written *for*

Not team members. These are the actors of our system, and the graded template requires this
column. For *Intelligent Course Registration Assistant*:

| User role | Typical stories |
|---|---|
| **Student** (primary) | register/login, browse courses, get recommendations, see conflicts, ask the assistant, submit registration |
| **Academic advisor** | review a student's plan, approve/reject an override, see why a course was recommended |
| **Administrator / Registrar** | manage the catalog, sections and timetable, set prerequisites and credit limits, open/close the registration period |
| *(optional)* **Instructor** | see the roster and capacity of their section |

## 3. Project split

| Capability | Owner | Notes |
|---|---|---|
| Recommendation system | Bakdaulet Omirzak | ranks courses against the study plan, completed courses and interests |
| Data model & catalog | Toleubek Yerassyl | courses, sections, timetable, transcripts, prerequisite graph — the foundation |
| Schedule conflict detection | Alpamys Naukan | detects timetable overlaps between selected sections |
| Eligibility checking | Alpamys Naukan | prerequisites, co-requisites, credit limits, program rules |
| Registration assistant (chatbot) | Tileuzhan Sairanbek | conversational entry point over the three engines above |
| Backlog & documentation | Nurdaulet Berdikul (PO) | goal → EPIC → story → feature, per week 01 template |
| Board, sprints, hand-ins | Toleubek Yerassyl (SM) | Jira, the user-story sheet and `weeks/sprint-XX/` stay in sync |

## 4. Backlog

- **Engineering execution:** Jira project `BYTAN` — https://bytan.atlassian.net/browse/BYTAN
- **Graded course backlog:** the user-story sheet
  <https://docs.google.com/spreadsheets/d/1ESr--O2f3eqb9-60THlUHsBDp0n42Z8FidnnsC8jBNQ/edit?gid=0#gid=0>;
  its Markdown snapshot and the list of gaps to close is [docs/backlog.md](docs/backlog.md).

## 5. Project subagents

Defined in `.claude/agents/`. Each one preloads the skills it needs from `.claude/skills/`.
Pick one agent per unit of work; do not run three of them at the same file.

| Agent | Owns | Never |
|---|---|---|
| [`bytan-frontend-engineer`](.claude/agents/bytan-frontend-engineer.md) | React/TypeScript, routing, forms, responsive UI, API types, frontend tests, accessibility | change the backend contract, invent backend fields, or decide eligibility/timetable rules in UI code |
| [`bytan-backend-engineer`](.claude/agents/bytan-backend-engineer.md) | FastAPI routes, Pydantic schemas, services, repositories, migrations, backend tests, OpenAPI quality | put business logic in routers, or let a prompt become the source of a business rule |
| [`bytan-ai-ml-engineer`](.claude/agents/bytan-ai-ml-engineer.md) | LLM orchestration, context engineering, prompts, tool calling, structured output, conversation state, grounding, evals | let the model decide eligibility, conflicts or scores; those come from `server/bytan/domain/` |
| [`bytan-product-designer`](.claude/agents/bytan-product-designer.md) | user flows, information hierarchy, UX states, responsive behaviour, accessibility, design tokens, implementation-ready specs | ship generic marketing aesthetics into an application flow |
| [`bytan-code-reviewer`](.claude/agents/bytan-code-reviewer.md) | reviewing a diff against the Jira acceptance criteria — architecture fit, contract compatibility, tests, privacy, scope creep | approve its own implementation work |

### Order, for a story that spans layers

Most real stories touch more than one. `/task` runs them in this order, and the order is not
arbitrary:

```text
bytan-product-designer      a substantial new screen → the spec goes into the Jira issue,
                            or docs/design/<short-title>.md for direct no-Jira work
        ↓                   (a screen built without a spec gets rebuilt)
bytan-backend-engineer      schemas, routes, domain, migration
        ↓                   (the frontend needs the schema to exist)
bytan-frontend-engineer     UI against that schema
        ↓
bytan-code-reviewer         pre-review of the whole diff
        ↓
@DEFTileu                   human review
        ↓
merge (checks green)  →  /done BYTAN-<n>  →  Готово
```

`bytan-ai-ml-engineer` slots in where `server/bytan/assistant/` is touched — after the services it calls
exist, never before.

For Jira-backed work, still **one issue, one branch, one PR** across all of them. Direct no-Jira
requests use one branch and one PR. Split by layer in the commits, not in
the branches: a schema change and its frontend type mirror belong in the same PR, or `main`
holds a contract nobody can satisfy.

If the backend implementation is not ready but the frontend is blocked on it, land the Pydantic
schema plus a route returning fixture data first, as its own small PR. The frontend needs the
*schema*, not the logic.

### Review

Before creating **any PR, including Draft**, the independent `bytan-code-reviewer` must use
[code-review](.claude/skills/code-review/SKILL.md). Fix Blocker and Required findings and repeat
the affected review after changes. This gate also applies to documentation and process changes.

**Tileuzhan Sairanbek (`@DEFTileu`) reviews all code** (team decision, 2026-09-18). `CODEOWNERS`
requests him automatically; `/task` also sets him as reviewer on the PR.

`bytan-code-reviewer` is the pass that runs **before** him, not instead of him. Its job is to catch
the blockers so a human is not spending review time on a missing migration. An agent never approves
its own work.

TODO(team): decide who reviews when Tileuzhan is the author — GitHub will not request review from
the PR author, so those PRs currently have no reviewer assigned.

## 6. Course playbooks

These are course-artifact hats, not code subagents. State which one you are using when the task
spans more than a couple of steps.

### Lecture processor
Trigger: a new `.pptx`/`.pdf` lands in `docs/raw_lectures/`.
1. `python3 scripts/extract_material.py "<file>"` — never open the binary in context.
2. Write `docs/lectures/week-XX-<lecture|practice>-NN.md` in the week 01 structure.
3. Update `docs/lectures/README.md`.
4. Report what was image-only and therefore not captured.

Never summarise away a template, deadline, link or grading rule.

### Backlog agent
Works with the Product Owner. Turns the project goal into EPICs → user stories → features, keeps
`docs/project-brief.md` authoritative, and fills every column of the week 01 user story template.
Estimations and HC/HV classification are proposed by the agent, **decided** by the team. Mirrors
the result into Jira and the user-story sheet — it does not invent items that exist in neither.

### Sprint deliverable agent
Assembles `weeks/sprint-XX/` from Jira and the sprint's stories: sprint goal, backlog
snapshot, what was done, demo notes, retrospective, next sprint plan. Cross-checks the grading
sheet before writing any date. Marks anything unverified as `TODO(team)` rather than inventing it.

## 7. Ground rules for all agents

- Course facts come from `docs/lectures/*.md` and `docs/syllabus.md` only.
- Deliverables in English; team chat can be in any language.
- No fabricated deadlines, grades, instructor statements, board state or Jira state.
- No direct change to `main` — branch, PR, merge once checks are green. A merge deploys to
  production. See
  [`.claude/skills/git-pr-workflow/SKILL.md`](.claude/skills/git-pr-workflow/SKILL.md).
- Direct user requests can proceed without Jira. Follow the no-Jira path in [CLAUDE.md](CLAUDE.md)
  when no issue key is supplied or the user asks to skip Jira; never guess or report board state.
- Nothing is sent outward (email, a Google form, a Jira transition on someone else's issue)
  without a human saying go.
