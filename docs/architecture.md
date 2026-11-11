# Architecture — BYTAN

*Intelligent Course Registration Assistant.* Design decisions, last revised 2026-09-18. Update
this file when a decision changes; it feeds the sprint hand-ins and the final defence. Individual
decisions with alternatives and consequences are recorded as ADRs in [adr/](adr/).

## 1. Key domain insight

At SDU the portal already tells a student **which courses** they must take this semester (the
individual study plan). Each course is then split into sections — a lecture section (`04-N`) and a
practice section (`15-P`) — and the student picks **one of each**. So the hard part of registration
is not "what to take", it is **which combination of sections fits together**, given the student's
preferences and the seats still free.

That is where our service earns its grade: the portal shows the options, it does not assemble a
timetable for you and does not explain why a combination fails.

## 2. Repository shape

One monorepo. Frontend and backend are not split into separate repositories for the MVP.

```text
bytan/
├── frontend/          React + TypeScript + Vite
│   └── src/api/generated/   ← generated from the backend's OpenAPI schema, never hand-edited
├── backend/           FastAPI + Pydantic + SQLAlchemy + Alembic
│   └── app/
│       ├── api/       HTTP layer only
│       ├── services/  application layer / use cases
│       ├── domain/    deterministic engines (eligibility, timetable, recommendations)
│       ├── repositories/  persistence + the SDU adapter
│       └── ai/        LLM orchestration, tools, prompts, evals
├── fixtures/synthetic/   the offline dataset the demo runs on
├── docs/
├── weeks/             course sprint deliverables
├── .claude/           project subagents, skills, hooks
└── .github/           CI, PR template, CODEOWNERS
```

## 3. Layering

```text
   HTTP            app/api/routes        request/response only, no business rules
     │
     ▼
 application        app/services         orchestration, transactions, use cases
     │
     ▼
   domain           app/domain           pure deterministic rules, no I/O, no framework
     │
     ▼
 adapters           app/repositories     database, SDU adapter, fixtures
```

Dependencies point downward only. `app/domain/` imports nothing from `app/api/`, `app/db/` or
`app/ai/`; it takes plain dataclasses in and returns plain dataclasses out. That is what makes the
grading-critical algorithms testable without a database, a web server or a model call.

`app/ai/` sits *beside* the application layer, not above the domain: it calls services, it never
re-implements a rule.

## 4. Data pipeline

```text
SDU portal
   │  (read-only, own account)
   ▼
[1] SDU adapter ──────► fixtures/synthetic/*.json   (normalized snapshot, anonymized)
   ▼
[2] Domain model: courses · sections (N/P) · time slots · transcript · prerequisites
   ▼
[3] Eligibility checker ──► eligible / locked + reason
   ▼
[4] Course recommender ──► ranked list of courses to take this semester
   ▼
[5] Timetable builder ───► conflict-free (lecture + practice) combinations, scored by preference
   ▼
[6] AI assistant ────────► natural-language front end over 3–5
```

Every stage reads the stage above through a fixed data contract, never through the portal.
**Only [1] talks to SDU.** This is what lets the demo run after the registration window closes.

## 5. [1] SDU integration

- Read-only. Snapshot export and parsers live in `backend/app/repositories/sdu/`, owned by Tileuzhan.
- Output is a **normalized JSON snapshot** committed as a fixture (anonymized), not a live call
  inside the app. Everything else is developed against that snapshot.
- Only the SDU adapters (`repositories/sdu/` and `repositories/sdu_platform/`) understand SDU
  response shapes. If SDU changes, only the adapter breaks.
- Re-export the snapshot when portal data changes; keep the fixture format stable.
- **Live data and SDU sign-in go only through SDU Platform OAuth** (`backend/app/repositories/sdu_platform/`,
  `services/sdu_platform_auth.py`): authorization code + PKCE, read-only `data:read` scope. BYTAN
  never receives an SDU password or a portal cookie; it stores only the provider's access token,
  Fernet-encrypted (`SDU_SESSION_KEY`). With no valid token a live request answers 401
  `sdu_session_expired`. E-mail registration is open only where SDU Platform sign-in is not
  available.
- **Out of scope: no automatic submission of a real registration to the live portal.** The
  assistant produces a plan; a human presses the button in the portal. Auto-registering into a live
  university system is an irreversible action against a shared production service and is not
  something a course project should do. Our own "register" story writes to **our** database only.

## 6. [2] Data model (minimum)

| Entity | Fields that matter |
|---|---|
| Course | code, title, credits, type (mandatory/elective), department |
| Section | course code, kind (`N` lecture / `P` practice), number, instructor, capacity, free seats |
| TimeSlot | section, weekday, start, end, room |
| Student | program, year, credit limit, completed courses (code + grade), current plan |
| Prerequisite | course → required course(s), co-requisites |

Sections are the atomic unit — conflicts, capacity and preferences all live at section level.

Persistence: PostgreSQL via SQLAlchemy 2.x, migrations with Alembic
([ADR-0002](adr/0002-persistence-postgresql-sqlalchemy-alembic.md)). Tests run against SQLite where
the schema allows it and against the fixtures otherwise; a separate CI job repeats the
PostgreSQL-specific checks (see `backend/README.md`).

## 7. [3] Eligibility & the prerequisite graph — do we need it?

**Yes, but a small one.** Argument for cutting it: the portal already hides courses you cannot
take, so a checker looks redundant. Argument for keeping it — three things the portal does not do:

1. **Explanation.** "Locked because you have not passed INF 251" is our feature, not the portal's.
2. **Forward planning.** Which courses does taking X *unlock* next semester? This is the whole
   reason a graph beats a flat list, and it is the strongest demo moment.
3. **Co-requisites** across the whole selection: a blocked companion cannot satisfy another course.

Scope it as an **adjacency list over our own program's ~40–60 courses**, not the university
catalog, not a graph database. `{course: [prerequisites]}` in JSON plus a traversal function is
enough. Eligibility requires passed prerequisites, eligible selected or passed co-requisites,
and a course that has not already been passed. Credit totals do not restrict selection.

Implementation: `backend/app/domain/eligibility/`.

## 8. [4] Recommendation — how it works

Two layers. Do not mix them up: they answer different questions.

### Layer A — which courses (course level)

Input: study plan, completed courses, interests, eligibility results.
Output: ranked list of courses for this semester.

Score = weighted sum of:

| Signal | Why |
|---|---|
| Mandatory this semester in the study plan | highest weight — these are not optional |
| Retake needed (failed / low grade) | must be scheduled first |
| Unlocking power (how many future courses this one opens) | takes a bottleneck course early |
| Student's stated interest / department | the "preference" part |

Since the portal hands us the required list, Layer A is mostly **ordering and elective choice**,
not free-form discovery. Keep it explainable — every recommendation carries the reasons that
produced its score. A transparent weighted score beats an opaque model here: on the defence you
must justify it ([ADR-0004](adr/0004-transparent-weighted-recommendation-scoring.md)).

Implementation: `backend/app/domain/recommendations/`.

### Layer B — which sections (timetable level)

This is the real algorithm of the project.

Input: chosen courses, all their `N` and `P` sections with time slots, student preferences.
Output: complete conflict-free timetables, ranked.

- **Constraint satisfaction:** pick exactly one `N` and one `P` per course such that no two chosen
  slots overlap and no section is full.
- **Search:** backtracking with pruning. The search space is small (≈ 5 courses × a handful of
  sections), so exhaustive search with early conflict cut-off is enough — no solver library needed.
- **Hard constraints:** time overlap, section capacity, one lecture + one practice per course.
- **Soft preferences (scored, not enforced):** earliest start, minimum gaps, a free day, preferred
  instructor, campus/building continuity.
- **When no solution exists:** report *which pair of sections* makes it impossible and propose the
  smallest change (swap one section, drop one course).

Conflict detection is not a separate feature here; it is the hard constraint inside this search.
It is still exposed and demoed on its own for the grade.

Implementation: `backend/app/domain/timetable/`.

## 9. [6] AI assistant

The assistant is an **interface and orchestration layer**. It is not the source of truth for
prerequisites, eligibility, section availability, conflicts, scores, catalog facts or registration
state — all of those come from section 7–8 engines through typed tools.

```text
user message
    ↓
conversation state (preferences, current cart)
    ↓
intent + preference extraction        ← LLM, structured output
    ↓
tool selection / structured call      ← LLM
    ↓
BYTAN deterministic engine            ← app/services → app/domain
    ↓
structured result
    ↓
grounded explanation                  ← LLM, may only restate the structured result
```

The model may not invent a schedule, a course code, a prerequisite or an eligibility verdict. If a
tool returns `insufficient_data`, the assistant says so.

Provider access is behind one interface (`app/ai/orchestration/`), so the rest of the backend never
imports a vendor SDK ([ADR-0005](adr/0005-llm-as-interface-not-authority.md)).

Owned OpenRouter conversation turns use `NativeAgent`: one sequential bounded tool loop rather
than a mandatory intent-classification call. Native questions complete the HTTP turn, store a
private continuation, and resume under a new request claim. Service DTOs supply factual summaries
and previews; explicit revision-checked Apply saves a chosen variant. Manual/guided and stateless
paths retain their compatibility behavior. See [implementation evidence](plans/agent-assistant/IMPLEMENTATION.md)
for the enabled tool surface, privacy projection, limits, rollback requirements and checks.

### Intent taxonomy and routes

`AssistantPlan.intent` (`backend/app/ai/schemas/assistant_plan.py`) is **the** production
taxonomy: a closed set of six values. The local keyword classifier
(`app/ai/orchestration/local_intent.py`) picks one with no model call; the optional provider and
the native agent can only choose from the same set. Anything else is `unsupported`.

| Intent | Typical question | Deterministic target (`AssistantService`) |
|---|---|---|
| `list_courses` | "what courses are there", "список курсов" | course catalog list |
| `list_sections` | "how many seats in INF451", "покажи квоты" | section snapshot / catalog sections |
| `check_eligibility` | "can I take INF451", "why is INF451 locked", "tell me about INF451" | `EligibilityService.check_many`; its reasons name the missing prerequisite |
| `build_timetable` | "build a timetable, free Friday" | `build_timetables` after the guided course and preference questions |
| `check_draft` | "do my sections overlap", "есть ли пересечения" | `find_conflicts` + `suggest_alternative_sections` on the saved draft |
| `unsupported` | small talk, "register me", a credit-limit question | capabilities text and a goal question; no tool runs |

A message that matches two intents is reported as `multiple_intents` (low confidence) so the
service can ask which one was meant; a negated request is never routed to the opposite action.
The legacy 9-value `Intent` enum, the `Assistant` class and `prompts/system.md` predate this
taxonomy. Only evals import `Assistant` today; the `/registration/tools` route uses
`ToolRegistry` directly and does not depend on them. They do not decide production routing.

No vector database for the catalog, prerequisites or timetable — those are structured data and
belong behind tools. Retrieval is reconsidered only for genuinely large unstructured policy text;
see `.claude/skills/ai-ml-engineering/rag.md`.

Evals live in `backend/app/ai/evals/` and run without calling a live model.

## 10. API contract

FastAPI's OpenAPI schema is the single contract between backend and frontend. The TypeScript
client and types under `frontend/src/api/generated/` are generated from it and never hand-edited.
Details and the regeneration command: [api-contract.md](api-contract.md),
[ADR-0003](adr/0003-openapi-generated-typescript-client.md).

## 11. Risks

| Risk | Mitigation |
|---|---|
| Registration window closes, portal access is gone | fixture snapshot taken early (sprint 2) |
| Portal HTML/API changes | only the adapter breaks, the rest reads normalized JSON |
| Real student data leaks into git | anonymize in the adapter, own account only, secret scanning in CI |
| Timetable search explodes on large inputs | prune on first conflict, cap the number of solutions |
| The assistant states something the engines never said | tool-only grounding + eval suite on every PR that touches `app/ai/` |
| Frontend and backend drift apart | generated client + CI check that the committed client matches the schema |
